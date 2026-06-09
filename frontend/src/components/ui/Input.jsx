export default function Input({ label, error, ...props }) {
  return (
    <div className="space-y-1">
      {label && <label className="block text-sm font-medium text-text-muted">{label}</label>}
      <input
        className={`w-full bg-background border border-white/10 rounded-xl px-4 py-2 text-text-main focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all ${error ? 'border-danger' : ''}`}
        {...props}
      />
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
