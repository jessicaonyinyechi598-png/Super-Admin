import { useSearchParams } from 'react-router-dom';

export function Placeholder({ title, phase }: { title: string; phase: string }) {
  const [params] = useSearchParams();
  const filters = Array.from(params.entries());

  return (
    <div>
      <h1 className="page-title">{title}</h1>
      <div className="panel">
        <div className="empty">
          <strong>Not built yet</strong>
          <span>Planned for: {phase}.</span>
          {filters.length > 0 && (
            <span className="chips">
              {filters.map(([k, v]) => (
                <span className="chip" key={k + v}>
                  Filter: {k} = {v}
                </span>
              ))}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
