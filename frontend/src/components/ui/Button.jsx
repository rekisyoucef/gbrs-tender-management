export default function Button({
  children,
  variant = 'primary',
  className = '',
  glow = false,
  ...props
}) {
  const variants = {
    primary: 'bg-primary text-background hover:bg-primary/90',
    secondary: 'bg-secondary text-white hover:bg-secondary/90',
    outline: 'border border-primary/50 text-primary hover:bg-primary/10',
    danger: 'bg-danger text-white hover:bg-danger/90',
  };

  return (
    <button
      className={`px-4 py-2 rounded-xl font-medium transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${glow ? 'btn-glow' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
