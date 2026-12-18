export default function Skeleton({ className = '', style = {} }) {
  return <span aria-hidden="true" className={`skeleton ${className}`.trim()} style={style} />;
}