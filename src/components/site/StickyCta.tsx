import { useEffect, useState } from "react";
import SmartLink from "@/components/site/SmartLink";

/**
 * Bouton d'action fixé en bas d'écran, sur mobile seulement. Il apparaît une fois le haut de page
 * dépassé et se masque tant qu'un des blocs indiqués (boutons du haut, appel final) est visible,
 * pour ne jamais doubler un bouton déjà à l'écran. Laisse la place de la bulle Crisp à droite.
 */
export default function StickyCta({ href, label, hideWhenVisible }: { href: string; label: string; hideWhenVisible: string[] }) {
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 400);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const io = new IntersectionObserver((entries) => {
      setVisible((prev) => {
        const next = { ...prev };
        for (const e of entries) next[e.target.id] = e.isIntersecting;
        return next;
      });
    });
    for (const id of hideWhenVisible) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => { window.removeEventListener("scroll", onScroll); io.disconnect(); };
  }, [hideWhenVisible.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = scrolled && !Object.values(visible).some(Boolean);

  return (
    <div
      className={`fixed bottom-0 left-0 right-[76px] z-40 px-4 pb-[max(16px,env(safe-area-inset-bottom))] transition-all duration-300 md:hidden ${shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0"}`}
      aria-hidden={!shown}
    >
      <SmartLink
        href={href}
        tabIndex={shown ? 0 : -1}
        className="ks-btn ks-grad-border flex h-[52px] w-full items-center justify-center gap-2 rounded-full text-[16px] font-semibold shadow-[0_10px_30px_rgba(20,19,18,0.25)]"
      >
        {label} <span aria-hidden="true">→</span>
      </SmartLink>
    </div>
  );
}
