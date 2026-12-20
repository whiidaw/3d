from __future__ import annotations

from copy import deepcopy
from pathlib import Path

import pytest
import yaml

from feasibility import MATRIX_PATH, defaults, evaluate, nearest_valid, validate


@pytest.fixture(scope="module")
def matrix():
    with MATRIX_PATH.open("r", encoding="utf-8") as file:
        return yaml.safe_load(file)


def _family(matrix, family_id):
    return next(family for family in matrix["families"] if family["family_id"] == family_id)


def _evaluate(matrix, family_id, overrides=None, material_id=None, printer_id=None):
    family = _family(matrix, family_id)
    params = defaults(family)
    params.update(overrides or {})
    return evaluate(family_id, params, material_id or family["default_material_id"], printer_id or family["default_printer_id"])


def test_shipped_capability_matrix_validates_with_zero_errors(matrix):
    assert Path("capabilities.yaml").is_file()
    assert validate(matrix) == []


@pytest.mark.parametrize("family_id", ["desk_organizer", "planter_pot", "replacement_bracket", "tabletop_miniature"])
def test_each_family_default_is_feasible_on_declared_pair(matrix, family_id):
    family = _family(matrix, family_id)
    verdict = evaluate(family_id, defaults(family), family["default_material_id"], family["default_printer_id"])
    assert verdict.feasible is True
    assert verdict.violated_rules == []


@pytest.mark.parametrize(
    ("family_id", "overrides", "material_id", "rule_id"),
    [
        ("desk_organizer", {"height_mm": 300}, "pla", "fits_z"),
        ("desk_organizer", {"compartments": 13}, "pla", "compartments_max"),
        ("desk_organizer", {"width_mm": 50, "compartments": 2}, "pla", "compartment_size"),
        ("desk_organizer", {"wall_mm": 0.5}, "pla", "wall_min"),
        ("planter_pot", {"drain_hole_mm": 1}, "pla", "drain_clearance"),
        ("replacement_bracket", {"hole_diameter_mm": 1}, "pla", "hole_clearance"),
        ("tabletop_miniature", {"height_mm": 200}, "resin_standard", "size_range"),
    ],
)
def test_invalid_configurations_report_expected_rule(matrix, family_id, overrides, material_id, rule_id):
    verdict = _evaluate(matrix, family_id, overrides, material_id)
    assert verdict.feasible is False
    assert rule_id in verdict.violated_rules
    assert any(verdict.reasons)


def test_unsupported_material_is_rejected_before_rule_evaluation(matrix):
    verdict = _evaluate(matrix, "planter_pot", material_id="resin_standard")
    assert verdict.feasible is False
    assert verdict.violated_rules == ["supported_materials"]


def test_unsupported_printer_is_rejected_before_rule_evaluation(matrix):
    verdict = _evaluate(matrix, "desk_organizer", printer_id="saturn4_ultra")
    assert verdict.feasible is False
    assert verdict.violated_rules == ["printer_ids"]


@pytest.mark.parametrize(
    ("family_id", "overrides", "material_id", "printer_id"),
    [
        ("desk_organizer", {"width_mm": 140, "multi_color": True}, "pla", "bambu_p2s"),
        ("desk_organizer", {"width_mm": 180, "compartments": 6}, "pla", "bambu_p2s"),
        ("planter_pot", {"height_mm": 140, "drain_hole_mm": 6}, "petg", "prusa_core_one"),
        ("replacement_bracket", {"hole_diameter_mm": 8, "wall_mm": 3}, "tpu", "neptune4_max"),
        ("tabletop_miniature", {"height_mm": 90, "overhang_mm": 2}, "resin_standard", "jupiter2"),
    ],
)
def test_non_default_feasible_configuration_per_family(matrix, family_id, overrides, material_id, printer_id):
    verdict = _evaluate(matrix, family_id, overrides, material_id, printer_id)
    assert verdict.feasible is True
    assert verdict.violated_rules == []
    assert verdict.reasons == []


def test_validator_rejects_unknown_references_and_malformed_rules(matrix):
    broken = deepcopy(matrix)
    broken["families"][0]["printer_ids"].append("not_a_printer")
    broken["families"][0]["supported_materials"].append("not_a_material")
    broken["families"][0]["feasibility_rules"].append({"rule_id": "bad_syntax", "expression": "params["})
    errors = validate(broken)
    assert any("unknown printer not_a_printer" in error.message for error in errors)
    assert any("unknown material not_a_material" in error.message for error in errors)
    assert any("syntax error" in error.message for error in errors)


def test_expression_evaluator_rejects_calls_other_than_max(matrix):
    broken = deepcopy(matrix)
    broken["families"][0]["feasibility_rules"][0]["expression"] = "__import__('os')"
    errors = validate(broken)
    assert any("only positional calls to max() are allowed" in error.message for error in errors)


def test_single_maximum_violation_suggests_boundary_without_mutating_params(matrix):
    family = _family(matrix, "planter_pot")
    params = defaults(family) | {"drain_hole_mm": 25}
    original = params.copy()
    verdict = evaluate("planter_pot", params, "pla", "bambu_p2s")
    assert verdict.nearest_valid_hint["params"]["drain_hole_mm"] == 20
    assert "drain_hole_mm_max" in verdict.violated_rules
    assert params == original


def test_single_minimum_violation_suggests_boundary(matrix):
    family = _family(matrix, "desk_organizer")
    verdict = evaluate("desk_organizer", defaults(family) | {"depth_mm": 10}, "pla", "bambu_p2s")
    assert verdict.nearest_valid_hint["params"]["depth_mm"] == 20


def test_coupled_compartment_rule_searches_joint_step_grid(matrix):
    family = _family(matrix, "desk_organizer")
    verdict = evaluate("desk_organizer", defaults(family) | {"width_mm": 20, "compartments": 12}, "pla", "bambu_p2s")
    assert "compartment_size" in verdict.violated_rules
    assert verdict.nearest_valid_hint["params"]["width_mm"] / verdict.nearest_valid_hint["params"]["compartments"] >= 30
    assert "nearest" in verdict.nearest_valid_hint["reason"]


def test_multiple_failed_rules_and_messages_are_returned_in_order(matrix):
    family = _family(matrix, "planter_pot")
    params = defaults(family) | {"drain_hole_mm": 0}
    verdict = evaluate("planter_pot", params, "pla", "bambu_p2s")
    assert verdict.violated_rules == ["drain_hole_mm_min", "drain_clearance"]
    assert [item["rule_id"] for item in verdict.as_dict()["violations"]] == verdict.violated_rules
    assert all(item["message"] in verdict.reasons for item in verdict.as_dict()["violations"])
    assert "also resolves" in verdict.nearest_valid_hint["reason"]


def test_joint_search_returns_guidance_when_no_valid_point_exists(matrix):
    family = deepcopy(_family(matrix, "desk_organizer"))
    family["feasibility_rules"] = [{"rule_id": "impossible", "expression": "params['width_mm'] < 0", "message": "Width cannot be negative."}]
    params = defaults(family)
    failed = [{"rule_id": "impossible", "params": ["width_mm"]}]
    hint, stats = nearest_valid(family, params, failed, matrix["materials"][0], matrix["printers"][0], matrix)
    assert hint is None
    assert stats["grid_size"] > 0


def test_nearest_hint_uses_step_aligned_values(matrix):
    family = _family(matrix, "desk_organizer")
    verdict = evaluate("desk_organizer", defaults(family) | {"wall_mm": 1.25}, "pla", "bambu_p2s")
    nearest = verdict.nearest_valid_hint["params"]["wall_mm"]
    assert nearest in {1.2, 1.3}
    assert abs((nearest - 0.4) / 0.1 - round((nearest - 0.4) / 0.1)) < 1e-8


def test_rule_message_includes_requested_value_and_input_remains_unchanged(matrix):
    family = _family(matrix, "desk_organizer")
    params = defaults(family) | {"width_mm": 20, "compartments": 12}
    original = params.copy()
    verdict = evaluate("desk_organizer", params, "pla", "bambu_p2s")
    assert any("Requested: width_mm=20, compartments=12" in message for message in verdict.reasons)
    assert params == original
