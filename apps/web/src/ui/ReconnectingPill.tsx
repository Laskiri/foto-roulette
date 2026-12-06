export function ReconnectingPill({ visible }: { visible: boolean }) {
  // The live region stays mounted so that screen readers announce the text when it appears.
  return (
    <div role="status" className="pill-region">
      {visible && <span className="reconnecting-pill">Genopretter forbindelse…</span>}
    </div>
  );
}
