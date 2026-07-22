export default function NotFound() {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "2rem",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
        <h1
          style={{
            fontSize: "2rem",
            fontWeight: "normal",
            borderRight: "1px solid var(--fg3)",
            paddingRight: "1rem",
            margin: 0,
            lineHeight: 1,
          }}
        >
          404
        </h1>
        <p style={{ margin: 0, color: "var(--fg2)", fontSize: "1rem" }}>
          This page could not be found.
        </p>
      </div>
    </div>
  );
}
