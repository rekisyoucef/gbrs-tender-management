export default function Card({ children, className = '' }) {
  return (
    <div className={`bg-card border border-white/5 rounded-xl shadow-soft p-6 ${className}`}>
      {children}
    </div>
  );
}
