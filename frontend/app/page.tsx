export default function Home() {
  return (
    <main style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2rem',
      fontFamily: 'system-ui, sans-serif',
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      color: 'white'
    }}>
      <h1 style={{ fontSize: '3rem', marginBottom: '1rem' }}>BusinessOS</h1>
      <p style={{ fontSize: '1.25rem', marginBottom: '2rem', opacity: 0.9 }}>
        Multi-module business management platform
      </p>
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <a href="/dukaan" style={cardStyle}>DukaanOS (Kirana)</a>
        <a href="/stationery" style={cardStyle}>StationeryOS</a>
        <a href="/clothing" style={cardStyle}>ClothingOS</a>
        <a href="/gym" style={cardStyle}>GymOS</a>
      </div>
      <p style={{ marginTop: '2rem', opacity: 0.7, fontSize: '0.875rem' }}>
        API: <a href="/api" style={{ color: 'inherit', textDecoration: 'underline' }}>/api</a> |
        Health: <a href="/health" style={{ color: 'inherit', textDecoration: 'underline' }}>/health</a>
      </p>
    </main>
  );
}

const cardStyle: React.CSSProperties = {
  padding: '1.5rem 2rem',
  background: 'rgba(255,255,255,0.15)',
  borderRadius: '0.75rem',
  textDecoration: 'none',
  color: 'white',
  fontWeight: 500,
  transition: 'background 0.2s',
};