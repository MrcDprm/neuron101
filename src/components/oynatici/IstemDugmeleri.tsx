import { useState } from "react";
import type { UiMetni } from "@/i18n/ui.ts";

// Prompt sahnelerinde Kendin dene: sahnedeki tam prompt adres içinde Claude'a ya da ChatGPT'ye gider, ziyaretçi
// kendi hesabıyla dener. Adrese yalnızca sitenin kendi örnek metni konur. Ürün adresteki promptu almazsa
// kopyala düğmesi kalır. Karar kaydı 010, bölüm 1.
const ADRES = {
  claude: (s: string) => `https://claude.ai/new?q=${encodeURIComponent(s)}`,
  chatgpt: (s: string) => `https://chatgpt.com/?q=${encodeURIComponent(s)}`,
} as const;

export default function IstemDugmeleri({
  istem,
  not,
  ui,
}: {
  istem: string;
  not: string | null;
  ui: UiMetni;
}) {
  const [kopyalandi, setKopyalandi] = useState(false);
  async function kopyala() {
    try {
      await navigator.clipboard.writeText(istem);
      setKopyalandi(true);
      setTimeout(() => setKopyalandi(false), 1500);
    } catch {
      // Pano izni yoksa düğme sessizce eski haline döner; prompt sahnede ve kod panelinde okunabilir.
      setKopyalandi(false);
    }
  }
  return (
    <>
      {not && <p className="istem-notu">{not}</p>}
      {istem && (
        <p className="istem-dugmeleri">
          <span>{ui.istemDene}</span>{" "}
          <a
            href={ADRES.claude(istem)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {ui.claudeDene}
          </a>{" "}
          <a
            href={ADRES.chatgpt(istem)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {ui.chatgptDene}
          </a>{" "}
          <button type="button" onClick={() => void kopyala()}>
            {kopyalandi ? ui.istemKopyalandi : ui.istemKopyala}
          </button>
        </p>
      )}
    </>
  );
}
