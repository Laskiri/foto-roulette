import type { RoomCode } from '@foto-roulette/shared';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { Button, Card } from '../../ui';
import { joinUrl, shareJoinLink } from './share';

export const TOAST_MS = 3000;
/** Long enough to type off a link that could not be copied. */
export const FAILED_TOAST_MS = 12_000;

/** The room code, its QR code and *Del link*. */
export function Invite({ roomCode }: { roomCode: RoomCode }) {
  const [toast, setToast] = useState<{ text: string; ms: number } | null>(null);
  const url = joinUrl(roomCode);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.ms);
    return () => clearTimeout(timer);
  }, [toast]);

  const share = async () => {
    setToast(null);
    const outcome = await shareJoinLink(roomCode);
    if (outcome === 'copied') {
      setToast({ text: 'Linket er kopieret! 📋', ms: TOAST_MS });
    } else if (outcome === 'failed') {
      setToast({ text: `Kunne ikke kopiere linket. Del det selv: ${url}`, ms: FAILED_TOAST_MS });
    }
  };

  return (
    <Card>
      <div className="lobby-invite">
        <div className="lobby-invite-code">
          <h2 className="lobby-label">Rumkode</h2>
          <p className="room-code">{roomCode}</p>
          <Button variant="secondary" className="lobby-share" onClick={() => void share()}>
            Del link
          </Button>
        </div>
        {/* Dark modules on a light ground, which every scanner reads. */}
        <QRCodeSVG
          className="lobby-qr"
          value={url}
          size={140}
          level="M"
          marginSize={4}
          fgColor="var(--color-on-highlight)"
          bgColor="var(--color-text)"
          title={`QR-kode til rum ${roomCode}`}
        />
      </div>
      {/* Stays mounted so that screen readers announce the text when it appears. */}
      <div className="lobby-toast-region" aria-live="polite">
        {toast && <p className="lobby-toast">{toast.text}</p>}
      </div>
    </Card>
  );
}
