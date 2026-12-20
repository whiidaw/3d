"""Safe capability-matrix validation and rule evaluation for Kothar Step 1."""

from __future__ import annotations

import ast
import re
from dataclasses import dataclass
from pathlib import Path
from itertools import product
from typing import Any

import yaml

MATRIX_PATH = Path(__file__).with_name("capabilities.yaml")
MAX_EXPRESSION_LENGTH = 512
MAX_AST_NODES = 80
MAX_SEARCH_POINTS = 250_000


@dataclass(frozen=True)
class ValidationError:
    path: str
    message: str

    def __str__(self) -> str:
        return f"{self.path}: {self.message}"


@dataclass(frozen=True)
class Verdict:
    feasible: bool
    reasons: list[str]
    violated_rules: list[str]
    nearest_valid_hint: dict[str, Any] | None = None
    violations: list[dict[str, str]] | None = None
    search_stats: dict[str, int | bool] | None = None

    def as_dict(self) -> dict[str, Any]:
        result: dict[str, Any] = {"feasible": self.feasible, "reasons": list(self.reasons), "violated_rules": list(self.violated_rules)}
        result["nearest_valid_hint"] = self.nearest_valid_hint
        result["violations"] = list(self.violations or [])
        result["search_stats"] = dict(self.search_stats or {})
        return result


class RuleExpressionError(ValueError):
    """An expression is invalid or uses an unsupported AST construct."""


ALLOWED_BINARY = (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod)
ALLOWED_COMPARE = (ast.Eq, ast.NotEq, ast.Lt, ast.LtE, ast.Gt, ast.GtE)
ALLOWED_NODES = (ast.Expression, ast.BoolOp, ast.And, ast.Or, ast.UnaryOp, ast.Not, ast.Compare, ast.Name, ast.Attribute, ast.Subscript, ast.Constant, ast.List, ast.Tuple, ast.Load, ast.BinOp, *ALLOWED_BINARY, *ALLOWED_COMPARE, ast.Call)
ALLOWED_ROOTS = {"params", "material", "printer", "size_guidance"}
MATERIAL_FIELDS = {"id", "tech", "min_wall_mm", "recommended_wall_mm", "clearance_mm", "overhang_limit_deg", "multi_color", "color_count", "bridge_max_mm", "min_hole_horizontal_mm", "min_hole_vertical_mm", "min_wall_supported_mm"}
PRINTER_FIELDS = {"id", "name", "tech", "build_volume_mm", "multi_color", "note"}
GUIDANCE_FIELDS = {"miniature_resin_max_mm", "functional_fdm_max_mm", "large_fdm_min_mm", "large_fdm_max_mm", "multi_color_materials", "resin_multi_color", "note"}


def _parse_expression(expression: str) -> ast.Expression:
    if not isinstance(expression, str) or not expression.strip():
        raise RuleExpressionError("expression must be a non-empty string")
    if len(expression) > MAX_EXPRESSION_LENGTH:
        raise RuleExpressionError("expression exceeds the length limit")
    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError as exc:
        raise RuleExpressionError(f"syntax error: {exc.msg}") from exc
    nodes = list(ast.walk(tree))
    if len(nodes) > MAX_AST_NODES:
        raise RuleExpressionError("expression exceeds the AST node limit")
    for node in nodes:
        if not isinstance(node, ALLOWED_NODES):
            raise RuleExpressionError(f"unsupported syntax: {type(node).__name__}")
        if isinstance(node, ast.Name) and node.id not in ALLOWED_ROOTS | {"max"}:
            raise RuleExpressionError(f"unknown name: {node.id}")
        if isinstance(node, ast.Attribute) and node.attr.startswith("_"):
            raise RuleExpressionError("private attributes are not allowed")
        if isinstance(node, ast.Call) and (not isinstance(node.func, ast.Name) or node.func.id != "max" or node.keywords or not node.args):
            raise RuleExpressionError("only positional calls to max() are allowed")
        if isinstance(node, ast.BinOp) and not isinstance(node.op, ALLOWED_BINARY):
            raise RuleExpressionError(f"unsupported operator: {type(node.op).__name__}")
        if isinstance(node, ast.Compare) and any(not isinstance(op, ALLOWED_COMPARE) for op in node.ops):
            raise RuleExpressionError("unsupported comparison operator")
        if isinstance(node, ast.BoolOp) and not isinstance(node.op, (ast.And, ast.Or)):
            raise RuleExpressionError("unsupported boolean operator")
        if isinstance(node, ast.Subscript) and not isinstance(node.slice, ast.Constant):
            raise RuleExpressionError("subscripts must use a literal key or index")
    if not any(isinstance(node, ast.Name) and node.id in ALLOWED_ROOTS for node in nodes):
        raise RuleExpressionError("expression must reference params, material, printer, or size_guidance")
    return tree


def _evaluate_node(node: ast.AST, context: dict[str, Any]) -> Any:
    if isinstance(node, ast.Expression): return _evaluate_node(node.body, context)
    if isinstance(node, ast.Constant): return node.value
    if isinstance(node, ast.Name):
        if node.id == "max": return max
        if node.id not in context: raise RuleExpressionError(f"missing evaluation context: {node.id}")
        return context[node.id]
    if isinstance(node, ast.Attribute):
        target = _evaluate_node(node.value, context)
        if not isinstance(target, dict) or node.attr not in target: raise RuleExpressionError(f"unknown capability attribute: {node.attr}")
        return target[node.attr]
    if isinstance(node, ast.Subscript):
        target = _evaluate_node(node.value, context)
        try: return target[node.slice.value]
        except (KeyError, IndexError, TypeError) as exc: raise RuleExpressionError(f"invalid subscript: {node.slice.value!r}") from exc
    if isinstance(node, ast.List): return [_evaluate_node(item, context) for item in node.elts]
    if isinstance(node, ast.Tuple): return tuple(_evaluate_node(item, context) for item in node.elts)
    if isinstance(node, ast.BoolOp):
        if isinstance(node.op, ast.And): return all(_evaluate_node(item, context) for item in node.values)
        return any(_evaluate_node(item, context) for item in node.values)
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not): return not _evaluate_node(node.operand, context)
    if isinstance(node, ast.BinOp):
        left, right = _evaluate_node(node.left, context), _evaluate_node(node.right, context)
        if isinstance(node.op, ast.Add): return left + right
        if isinstance(node.op, ast.Sub): return left - right
        if isinstance(node.op, ast.Mult): return left * right
        if isinstance(node.op, ast.Div): return left / right
        if isinstance(node.op, ast.FloorDiv): return left // right
        if isinstance(node.op, ast.Mod): return left % right
    if isinstance(node, ast.Compare):
        left = _evaluate_node(node.left, context)
        for operator, comparator in zip(node.ops, node.comparators):
            right = _evaluate_node(comparator, context)
            if isinstance(operator, ast.Eq): passed = left == right
            elif isinstance(operator, ast.NotEq): passed = left != right
            elif isinstance(operator, ast.Lt): passed = left < right
            elif isinstance(operator, ast.LtE): passed = left <= right
            elif isinstance(operator, ast.Gt): passed = left > right
            else: passed = left >= right
            if not passed: return False
            left = right
        return True
    if isinstance(node, ast.Call): return max(_evaluate_node(argument, context) for argument in node.args)
    raise RuleExpressionError(f"unsupported syntax: {type(node).__name__}")


def _load_matrix() -> dict[str, Any]:
    with MATRIX_PATH.open("r", encoding="utf-8") as file:
        matrix = yaml.safe_load(file)
    if not isinstance(matrix, dict): raise ValueError("capabilities.yaml must contain a mapping")
    return matrix


_CAPABILITIES = _load_matrix()


def defaults(family: str | dict[str, Any]) -> dict[str, Any]:
    """Return a fresh parameter dictionary of defaults for a family id or record."""
    record = family if isinstance(family, dict) else next((entry for entry in _CAPABILITIES.get("families", []) if entry.get("family_id") == family), None)
    if record is None: raise KeyError(f"unknown family: {family}")
    return {name: definition["default"] for name, definition in record.get("parameter_schema", {}).items() if isinstance(definition, dict) and "default" in definition}


def _family_by_id(capabilities: dict[str, Any], family_id: str) -> dict[str, Any] | None:
    return next((family for family in capabilities.get("families", []) if family.get("family_id") == family_id), None)


def _rule_parameters(expression: str) -> list[str]:
    tree = _parse_expression(expression)
    return list(dict.fromkeys(
        node.attr for node in ast.walk(tree)
        if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name) and node.value.id == "params"
    )) + list(dict.fromkeys(
        node.slice.value for node in ast.walk(tree)
        if isinstance(node, ast.Subscript) and isinstance(node.value, ast.Name) and node.value.id == "params" and isinstance(node.slice, ast.Constant)
    ))


def _render_rule_message(rule: dict[str, Any], context: dict[str, Any], schema: dict[str, Any]) -> str:
    template = rule.get("message", rule.get("reason", f"Capability rule {rule['rule_id']} was violated."))
    def replace(match: re.Match[str]) -> str:
        root, accessors = match.groups()
        value: Any = context[root]
        for attribute, index in re.findall(r"\.([A-Za-z_]\w*)|\[(\d+)\]", accessors):
            try:
                value = value[attribute] if attribute else value[int(index)]
            except (KeyError, IndexError, TypeError): return match.group(0)
        return str(value)
    rendered = re.sub(r"\{(params|material|printer|size_guidance)((?:\.[A-Za-z_]\w*|\[\d+\])*)\}", replace, template)
    names = _rule_parameters(rule["expression"])
    requested = [f"{name}={context['params'][name]}" for name in names if name in context["params"]]
    return f"{rendered} Requested: {', '.join(requested)}." if requested else rendered


def _evaluate_family_rules(family: dict[str, Any], params: dict[str, Any], material: dict[str, Any], printer: dict[str, Any], capabilities: dict[str, Any]) -> list[dict[str, Any]]:
    context = {"params": params, "material": material, "printer": printer, "size_guidance": capabilities.get("size_guidance", {})}
    failed: list[dict[str, Any]] = []
    schema = family.get("parameter_schema", {})
    for name, definition in family.get("parameter_schema", {}).items():
        value = params.get(name)
        parameter_type = definition.get("type", "number")
        numeric = isinstance(value, (int, float)) and not isinstance(value, bool)
        if parameter_type not in {"number", "count"} or not numeric:
            continue
        unit = definition.get("unit", "")
        suffix = f" {unit}" if unit and unit != "count" else ""
        if value < definition["min"]:
            failed.append({"rule_id": f"{name}_min", "message": f"{name} must be at least {definition['min']}{suffix} (got {value}).", "params": [name]})
        if value > definition["max"]:
            failed.append({"rule_id": f"{name}_max", "message": f"{name} must be at most {definition['max']}{suffix} (got {value}).", "params": [name]})
        if parameter_type == "count" and not isinstance(value, int):
            failed.append({"rule_id": f"{name}_integer", "message": f"{name} must be a whole-number count (got {value}).", "params": [name]})
        steps = (value - definition["min"]) / definition["step"]
        if abs(steps - round(steps)) > 1e-8:
            failed.append({"rule_id": f"{name}_step", "message": f"{name} must align to step {definition['step']} (got {value}).", "params": [name]})
    for rule in family.get("feasibility_rules", []):
        rule_id = rule["rule_id"]
        try:
            passed = _evaluate_node(_parse_expression(rule["expression"]), context)
            if not isinstance(passed, bool): raise RuleExpressionError("rule expression must evaluate to a boolean")
        except (RuleExpressionError, ArithmeticError, TypeError) as exc:
            passed = False
            message = f"Rule could not be evaluated safely: {exc}."
        else:
            message = _render_rule_message(rule, context, schema)
        if not passed:
            failed.append({"rule_id": rule_id, "message": message, "params": _rule_parameters(rule["expression"])})
    return failed


def nearest_valid(family: dict[str, Any], current_params: dict[str, Any], violated_rules: list[dict[str, Any]], material: dict[str, Any], printer: dict[str, Any], capabilities: dict[str, Any], last_edited_parameter: str | None = None) -> tuple[dict[str, Any] | None, dict[str, int]]:
    schema = family.get("parameter_schema", {})
    names = list(dict.fromkeys(name for rule in violated_rules for name in rule.get("params", []) if name in schema and schema[name].get("type", "number") in {"number", "count"}))
    if last_edited_parameter in names:
        names.remove(last_edited_parameter)
        names.append(last_edited_parameter)
    if not names:
        return None, {"grid_size": 0, "evaluated_points": 0}

    base = {name: current_params.get(name, definition["default"]) for name, definition in schema.items()}
    boundary_failures = [rule for rule in violated_rules if re.fullmatch(r"(.+)_(min|max)", rule["rule_id"]) and rule["rule_id"].rsplit("_", 1)[0] in schema]
    if len(boundary_failures) == 1:
        rule_id = boundary_failures[0]["rule_id"]
        name, direction = rule_id.rsplit("_", 1)
        definition = schema[name]
        if direction == "max":
            count = int((definition["max"] - definition["min"]) / definition["step"] + 1e-8)
            value = round(definition["min"] + count * definition["step"], len(str(definition["step"]).partition(".")[2]))
        else:
            value = definition["min"]
        candidate = {**base, name: value}
        if not _evaluate_family_rules(family, candidate, material, printer, capabilities):
            unit = definition.get("unit", "")
            suffix = f" {unit}" if unit and unit != "count" else ""
            reason = f"{name} requested {current_params.get(name)} is outside {definition['min']}–{definition['max']}{suffix}; {value} is the nearest valid boundary value."
            return {"params": {name: value}, "reason": reason}, {"grid_size": 1, "evaluated_points": 1}

    values_by_name: list[list[int | float]] = []
    targets: dict[str, float] = {}
    for name in names:
        definition = schema[name]
        step = definition["step"]
        count = int((definition["max"] - definition["min"]) / step + 1e-8) + 1
        precision = len(str(step).partition(".")[2])
        values = [round(definition["min"] + index * step, precision) for index in range(count) if definition["min"] + index * step <= definition["max"] + 1e-8]
        target = current_params.get(name, definition["default"])
        targets[name] = float(target)
        values.sort(key=lambda value: abs(value - targets[name]))
        values_by_name.append(values)
    grid_size = 1
    for values in values_by_name:
        grid_size *= len(values)
    if grid_size > MAX_SEARCH_POINTS:
        return None, {"grid_size": grid_size, "evaluated_points": 0, "search_limit_exceeded": 1}

    evaluated_points = 0
    best: tuple[float, dict[str, Any]] | None = None
    for point in product(*values_by_name):
        candidate = {**base, **dict(zip(names, point))}
        distance = sum(((candidate[name] - targets[name]) / max(schema[name]["max"] - schema[name]["min"], schema[name]["step"])) ** 2 for name in names)
        if best and distance > best[0] + 1e-12:
            continue
        evaluated_points += 1
        if not _evaluate_family_rules(family, candidate, material, printer, capabilities):
            if best is None or distance < best[0] - 1e-12:
                best = (distance, {name: candidate[name] for name in names})
    if best is None:
        return None, {"grid_size": grid_size, "evaluated_points": evaluated_points}

    candidate = {**base, **best[1]}
    remaining = _evaluate_family_rules(family, candidate, material, printer, capabilities)
    additionally_fixed = [rule["rule_id"] for rule in violated_rules if rule["rule_id"] not in {failure["rule_id"] for failure in remaining}]
    labels = ", ".join(f"{name} {value}{' ' + schema[name]['unit'] if schema[name].get('unit') and schema[name]['unit'] != 'count' else ''}" for name, value in best[1].items())
    reason = f"{labels} is the nearest step-aligned configuration satisfying all family rules."
    if additionally_fixed:
        reason = f"{labels} is the nearest valid setting; it also resolves {', '.join(additionally_fixed)}."
    return {"params": best[1], "reason": reason}, {"grid_size": grid_size, "evaluated_points": evaluated_points}


def _verdict_for(family: dict[str, Any], params: dict[str, Any], material: dict[str, Any], printer: dict[str, Any], capabilities: dict[str, Any], last_edited_parameter: str | None = None) -> Verdict:
    failed = _evaluate_family_rules(family, params, material, printer, capabilities)
    hint = None
    stats: dict[str, int | bool] = {"grid_size": 0, "evaluated_points": 0}
    if failed:
        hint, stats = nearest_valid(family, params, failed, material, printer, capabilities, last_edited_parameter)
        rule_count = len(family.get("feasibility_rules", [])) + len(family.get("parameter_schema", {})) * 4
        stats["rule_count"] = rule_count
        stats["estimated_rule_evaluations"] = int(stats["grid_size"]) * rule_count
        if hint is None:
            reason = (
                f"Nearest-valid search exceeded the {MAX_SEARCH_POINTS:,}-point safety cap; no candidate was evaluated, so validity is unknown."
                if stats.get("search_limit_exceeded")
                else "No valid configuration exists within this family's parameter bounds; consider a custom request."
            )
            hint = {"params": None, "reason": reason}
    violations = [{"rule_id": entry["rule_id"], "message": entry["message"]} for entry in failed]
    return Verdict(not failed, [entry["message"] for entry in failed], [entry["rule_id"] for entry in failed], hint, violations, stats)


def evaluate(family_id: str, params: dict[str, Any], material_id: str, printer_id: str, last_edited_parameter: str | None = None) -> Verdict:
    """Evaluate rules with a restricted AST interpreter; raw rule strings are never eval()'d."""
    family = _family_by_id(_CAPABILITIES, family_id)
    if family is None: return Verdict(False, [f"Unknown product family: {family_id}."], ["unknown_family"])
    material = next((item for item in _CAPABILITIES["materials"] if item.get("id") == material_id), None)
    if material is None: return Verdict(False, [f"Unknown material: {material_id}."], ["unknown_material"])
    if material_id not in family.get("supported_materials", []): return Verdict(False, [f"Material {material_id} is not supported by {family_id}."], ["supported_materials"])
    printer = next((item for item in _CAPABILITIES["printers"] if item.get("id") == printer_id), None)
    if printer is None: return Verdict(False, [f"Unknown printer: {printer_id}."], ["unknown_printer"])
    if printer_id not in family.get("printer_ids", []): return Verdict(False, [f"Printer {printer_id} is not approved for {family_id}."], ["printer_ids"])
    if material.get("tech") != family.get("tech") or printer.get("tech") != family.get("tech"):
        return Verdict(False, ["Family, material, and printer technologies must match."], ["technology_compatibility"])
    if not isinstance(params, dict): return Verdict(False, ["params must be a mapping."], ["invalid_params"])
    unknown = sorted(set(params) - set(family.get("parameter_schema", {})))
    if unknown: return Verdict(False, [f"Unknown parameter(s): {', '.join(unknown)}."], [f"unknown_parameter:{name}" for name in unknown])
    for name, definition in family.get("parameter_schema", {}).items():
        if name not in params: return Verdict(False, [f"Missing parameter: {name}."], [f"missing_parameter:{name}"])
        expected, value = definition.get("type", "number"), params[name]
        if expected == "number" and (not isinstance(value, (int, float)) or isinstance(value, bool)):
            return Verdict(False, [f"Parameter {name} must be numeric."], [f"parameter_type:{name}"])
        if expected == "count" and (not isinstance(value, int) or isinstance(value, bool)):
            return Verdict(False, [f"Parameter {name} must be an integer count."], [f"parameter_type:{name}"])
        if expected == "boolean" and not isinstance(value, bool):
            return Verdict(False, [f"Parameter {name} must be boolean."], [f"parameter_type:{name}"])
    return _verdict_for(family, params, material, printer, _CAPABILITIES, last_edited_parameter)


def validate(capabilities: dict[str, Any]) -> list[ValidationError]:
    """Check references, parameter schemas, typed expressions, and family defaults."""
    errors: list[ValidationError] = []
    if not isinstance(capabilities, dict): return [ValidationError("$", "capabilities must be a mapping")]
    printers, materials, families = (capabilities.get(key, []) for key in ("printers", "materials", "families"))
    if not all(isinstance(section, list) for section in (printers, materials, families)):
        return [ValidationError("$", "printers, materials, and families must be lists")]
    printer_map = {item.get("id"): item for item in printers if isinstance(item, dict)}
    material_map = {item.get("id"): item for item in materials if isinstance(item, dict)}
    family_ids: set[str] = set()
    for index, family in enumerate(families):
        path = f"families[{index}]"
        if not isinstance(family, dict):
            errors.append(ValidationError(path, "family must be a mapping")); continue
        family_id = family.get("family_id")
        if not family_id: errors.append(ValidationError(path, "family_id is required"))
        elif family_id in family_ids: errors.append(ValidationError(f"{path}.family_id", f"duplicate family id {family_id}"))
        family_ids.add(family_id)
        for printer_id in family.get("printer_ids", []):
            if printer_id not in printer_map: errors.append(ValidationError(f"{path}.printer_ids", f"unknown printer {printer_id}"))
        for material_id in family.get("supported_materials", []):
            if material_id not in material_map: errors.append(ValidationError(f"{path}.supported_materials", f"unknown material {material_id}"))
        schema = family.get("parameter_schema", {})
        if not isinstance(schema, dict) or not schema:
            errors.append(ValidationError(f"{path}.parameter_schema", "parameter_schema must be a non-empty mapping")); schema = {}
        for name, definition in schema.items():
            parameter_path = f"{path}.parameter_schema.{name}"
            if not isinstance(definition, dict):
                errors.append(ValidationError(parameter_path, "parameter definition must be a mapping")); continue
            for key in ("default", "min", "max", "step"):
                if key not in definition: errors.append(ValidationError(parameter_path, f"missing required field {key}"))
            if all(key in definition for key in ("default", "min", "max", "step")):
                if definition.get("type", "number") in {"number", "count"}:
                    vals = [definition[key] for key in ("default", "min", "max", "step")]
                    if any(not isinstance(value, (int, float)) or isinstance(value, bool) for value in vals): errors.append(ValidationError(parameter_path, "numeric parameters need numeric default/min/max/step"))
                    elif definition["min"] > definition["default"] or definition["default"] > definition["max"] or definition["step"] <= 0 or definition["min"] > definition["max"]: errors.append(ValidationError(parameter_path, "require min <= default <= max and step > 0"))
                    elif definition.get("type") == "count" and any(not isinstance(definition[key], int) or isinstance(definition[key], bool) for key in ("default", "min", "max", "step")): errors.append(ValidationError(parameter_path, "count parameters require integer default/min/max/step"))
                    elif abs((definition["default"] - definition["min"]) / definition["step"] - round((definition["default"] - definition["min"]) / definition["step"])) > 1e-8: errors.append(ValidationError(parameter_path, "default must align with the configured step"))
                elif definition.get("type") == "boolean":
                    if not isinstance(definition["default"], bool): errors.append(ValidationError(parameter_path, "boolean parameter default must be true or false"))
                else: errors.append(ValidationError(parameter_path, f"unsupported parameter type {definition.get('type')}"))
        rules = family.get("feasibility_rules", [])
        rule_ids: set[str] = set()
        for rule_index, rule in enumerate(rules):
            rule_path = f"{path}.feasibility_rules[{rule_index}]"
            if not isinstance(rule, dict): errors.append(ValidationError(rule_path, "rule must be a mapping")); continue
            rule_id = rule.get("rule_id")
            if not rule_id: errors.append(ValidationError(rule_path, "rule_id is required"))
            elif rule_id in rule_ids: errors.append(ValidationError(rule_path, f"duplicate rule id {rule_id}"))
            rule_ids.add(rule_id)
            if not isinstance(rule.get("message"), str) or not rule["message"].strip(): errors.append(ValidationError(f"{rule_path}.message", "message template is required"))
            try:
                tree = _parse_expression(rule.get("expression"))
                for node in ast.walk(tree):
                    if isinstance(node, ast.Attribute):
                        root = node.value.id if isinstance(node.value, ast.Name) else None
                        allowed = {"material": MATERIAL_FIELDS, "printer": PRINTER_FIELDS, "size_guidance": GUIDANCE_FIELDS}.get(root)
                        if allowed is not None and node.attr not in allowed: raise RuleExpressionError(f"unknown {root} field: {node.attr}")
                    if isinstance(node, ast.Subscript) and isinstance(node.value, ast.Name):
                        root, key = node.value.id, node.slice.value
                        if root == "params" and key not in schema: raise RuleExpressionError(f"unknown parameter: {key}")
                        if root == "printer" and key not in PRINTER_FIELDS: raise RuleExpressionError(f"unknown printer field: {key}")
                        if root == "material" and key not in MATERIAL_FIELDS: raise RuleExpressionError(f"unknown material field: {key}")
                        if root == "size_guidance" and key not in GUIDANCE_FIELDS: raise RuleExpressionError(f"unknown size_guidance field: {key}")
            except RuleExpressionError as exc: errors.append(ValidationError(f"{rule_path}.expression", str(exc)))
        if family_id and family.get("default_material_id") in material_map and family.get("default_printer_id") in printer_map and not any(error.path.startswith(path) for error in errors):
            material, printer = material_map[family["default_material_id"]], printer_map[family["default_printer_id"]]
            result = _verdict_for(family, defaults(family), material, printer, capabilities)
            if not result.feasible: errors.append(ValidationError(path, f"declared default is infeasible: {', '.join(result.violated_rules)}"))
    return errors


def _main() -> int:
    errors = validate(_CAPABILITIES)
    if errors:
        for error in errors: print(error)
        return 1
    print(f"Capability matrix valid: {len(_CAPABILITIES['families'])} families, 0 errors.")
    return 0


if __name__ == "__main__":
    raise SystemExit(_main())
