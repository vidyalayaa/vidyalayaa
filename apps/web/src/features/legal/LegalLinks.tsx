import { Link } from 'react-router-dom';

export const legalRoutes = [
  { to: '/disclaimer', label: 'Disclaimer' },
  { to: '/terms', label: 'Terms And Conditions' },
  { to: '/privacy', label: 'Privacy' },
  { to: '/cookies', label: 'Cookie Preferences' },
] as const;

export function LegalLinks({
  className = '',
  currentPath,
  onNavigate,
}: {
  className?: string;
  currentPath?: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className={className} aria-label="Legal and preferences">
      {legalRoutes.map((item) => {
        const active = currentPath === item.to;
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            onClick={onNavigate}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
