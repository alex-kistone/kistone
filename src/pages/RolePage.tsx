import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import SEO from "@/components/SEO";
import SiteLayout from "@/components/site/SiteLayout";
import PageSection from "@/components/site/PageSection";
import Cta from "@/components/site/Cta";
import SmartLink from "@/components/site/SmartLink";
import Highlight from "@/components/site/Highlight";
import { BoltWatermark } from "@/components/brand/Bolt";
import { LEGACY_ROLE_SLUGS, ROLE_PAGES, RPO_ROLE_PAGES, ROLES_UPDATED, roleBySlug, rolePath, type RolePage as Role } from "@/content/roles";
import { formatDate } from "@/lib/blog";
import { ROUTES } from "@/content/site";
import { restRpc } from "@/integrations/supabase/lazy";
import { palettes } from "@/lib/palettes";
import { rhythmLabel, verticalOf } from "@/lib/verticals";
import { cn } from "@/lib/utils";
import { saveHomeBrief } from "@/lib/homeBrief";
import StickyCta from "@/components/site/StickyCta";

const BASE_URL = "https://kistone.fr";
/** Grille pleine sur 3 colonnes : 3 profils, ou 6 quand il y a assez de vrais profils. */
const MIN_SHOWN = 3;
const FULL_GRID = 6;
/** Appel à l'action unique du site. */
const CTA_LABEL = "Je cherche un RPO";

type Shown = { name: string; job: string; xp: number | null; specialties: string[]; days: number | null; available: boolean; rating: number | null };

type Featured = {
  display_name: string; job_title: string | null; years_experience: number | null; specialties: string[] | null;
  weekly_capacity: number | null; available: boolean | null; availability_date: string | null; rating: number;
};

/** Derniers profils 4-5 étoiles de la spécialité (anonymisés), complétés par des exemples. */
function useProfiles(role: Role): Shown[] {
  const samples: Shown[] = role.samples.map((s) => ({ ...s, rating: null }));
  const [real, setReal] = useState<Shown[]>([]);
  useEffect(() => {
    let alive = true;
    restRpc<Featured[]>("list_featured_freelances", { _vertical: role.vertical, _limit: 12 }).then((data) => {
      if (!alive || !Array.isArray(data)) return;
      const matching = (data as Featured[]).filter((f) => !role.metiers || (f.specialties ?? []).some((s) => role.metiers!.includes(s)));
      setReal(matching.slice(0, FULL_GRID).map((f) => ({
        name: f.display_name,
        job: f.job_title || role.role,
        xp: f.years_experience,
        specialties: (f.specialties ?? []).slice(0, 3),
        days: f.weekly_capacity,
        available: f.available !== false,
        rating: f.rating,
      })));
    });
    return () => { alive = false; };
  }, [role.vertical, role.role, role.metiers]);
  if (real.length >= FULL_GRID) return real.slice(0, FULL_GRID);
  // Moins de 6 vrais profils : on en montre 3 (complétés par des exemples si besoin)
  return [...real, ...samples].slice(0, MIN_SHOWN);
}

function Stars({ n }: { n: number }) {
  return (
    <span className="flex items-center gap-0.5 text-[#E0A21B]" aria-label={`${n} étoiles sur 5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} width="13" height="13" viewBox="0 0 24 24" fill={i < n ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
        </svg>
      ))}
    </span>
  );
}

/** Carte profil cliquable : ouvre le formulaire avec ce profil indiqué dans la demande. */
function ProfileCard({ p, palette, onPick }: { p: Shown; palette: string; onPick: (p: Shown) => void }) {
  const tint = palettes[palette as keyof typeof palettes];
  const initials = p.name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <li className="flex">
      <button
        type="button"
        onClick={() => onPick(p)}
        aria-label={`Ce profil m'intéresse : ${p.name}, ${p.job}`}
        className="group flex w-full flex-col gap-4 rounded-[24px] border border-[rgba(20,19,18,0.06)] bg-white p-5 text-left shadow-ks-card transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_12px_32px_rgba(20,19,18,0.10)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ks-pink"
      >
      <span className="flex items-center gap-3.5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full font-ks-display text-[16px] font-semibold" style={{ background: tint.tint, color: tint.ink }} aria-hidden="true">
          {initials}
        </span>
        <span className="block min-w-0 flex-1">
          <span className="block truncate font-ks-display text-[19px] font-semibold tracking-[-0.02em]">{p.name}</span>
          {/* Le métier est l'information clé : sur deux lignes plutôt que coupé */}
          <span className="line-clamp-2 text-[13px] leading-[1.35] text-ks-soft">{p.job}{p.xp ? <span className="whitespace-nowrap">{` · ${p.xp} ans`}</span> : ""}</span>
        </span>
        {p.rating ? <Stars n={p.rating} /> : <span className="text-[12px] text-ks-subtle">Exemple</span>}
      </span>
      {p.specialties.length > 0 && (
        <span className="flex flex-wrap gap-1.5">
          {p.specialties.map((s) => (
            <span key={s} className="rounded-full bg-[#F1ECE5] px-2.5 py-1 text-[12px] text-ks-ink-2">{s}</span>
          ))}
        </span>
      )}
      <span className="mt-auto flex items-center justify-between border-t border-[rgba(20,19,18,0.08)] pt-3 text-[13px]">
        <span className="font-semibold">{rhythmLabel(p.days)}</span>
        <span className={cn("flex items-center gap-1.5 text-[12px] font-medium", p.available ? "text-[#17663F]" : "text-ks-soft")}>
          <span className={cn("h-1.5 w-1.5 rounded-full", p.available ? "bg-[#2F9A63]" : "bg-[#B8B0A4]")} aria-hidden="true" />
          {p.available ? "Disponible" : "Bientôt disponible"}
        </span>
      </span>
      <span className="text-[13px] font-semibold text-ks-ink transition-colors group-hover:text-ks-pink">
        Ce profil m'intéresse <span aria-hidden="true">→</span>
      </span>
      </button>
    </li>
  );
}

const Section = PageSection;

/** Formats d'intervention proposés par famille (bloc « En bref »). */
const FORMATS: Record<Role["vertical"], string> = {
  engineer: "Mission ou contract-to-hire",
  product: "Mission ou contract-to-hire",
  leader: "Fractional ou mission",
  rpo: "Au jour, intégré à vos équipes",
};

export default function RolePage() {
  const { slug } = useParams();
  const role = roleBySlug(slug);
  if (!role) {
    // Anciennes pages C-Level : vers la famille la plus proche, sinon l'accueil
    const legacy = slug ? LEGACY_ROLE_SLUGS[slug] : null;
    return <Navigate to={legacy ? rolePath({ slug: legacy }) : "/"} replace />;
  }
  return <RoleContent key={role.slug} role={role} />;
}

function RoleContent({ role }: { role: Role }) {
  const v = verticalOf(role.vertical);
  const profiles = useProfiles(role);
  const navigate = useNavigate();
  // Clic sur une carte : le profil est repris dans la demande (récapitulatif et email à Kistone)
  const pickProfile = (p: Shown) => {
    const who = p.rating ? `${p.name}, ${p.job}` : p.job;
    const xp = p.xp ? `, ${p.xp} ans d'expérience` : "";
    const tags = p.specialties.length ? ` (${p.specialties.join(", ")})` : "";
    saveHomeBrief(`Je cherche un ${role.role} freelance. Profil qui m'intéresse : ${who}${xp}${tags}.`);
    navigate(needHref);
  };
  const needHref = `${ROUTES.recruit}?fonction=${role.vertical}`;
  const url = `${BASE_URL}${rolePath(role)}`;

  const figures = [
    { value: "48 h", label: "pour un premier profil présélectionné" },
    { value: "1 sem.", label: "pour démarrer la mission" },
    { value: "1 à 5 j", label: "par semaine, ajustables" },
    { value: `${role.rate[0]}–${role.rate[1]}\u00a0€`, label: "Budget indicatif HT par jour" },
  ];

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: role.seoTitle,
      serviceType: role.role,
      description: role.seoDescription,
      url,
      areaServed: "FR",
      provider: { "@type": "Organization", name: "Kistone", url: BASE_URL },
      offers: { "@type": "Offer", priceCurrency: "EUR", priceSpecification: { "@type": "UnitPriceSpecification", minPrice: role.rate[0], maxPrice: role.rate[1], priceCurrency: "EUR", unitText: "jour" } },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: role.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      url,
      name: role.seoTitle,
      inLanguage: "fr-FR",
      dateModified: ROLES_UPDATED,
      publisher: { "@type": "Organization", name: "Kistone", url: BASE_URL },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Kistone", item: BASE_URL },
        { "@type": "ListItem", position: 2, name: role.role, item: url },
      ],
    },
  ];

  return (
    <SiteLayout>
      <SEO title={role.seoTitle} description={role.seoDescription} path={rolePath(role)} image={`/og/${role.slug}.png`} jsonLd={jsonLd} />

      {/* Promesse */}
      <section className="relative isolate mx-auto max-w-ks px-5 pt-12 md:px-8 md:pt-[72px] xl:px-0">
        <BoltWatermark strokeWidth={14} className="-right-24 -top-24 h-[620px] w-auto rotate-[14deg] md:h-[760px]" />
        <p className="text-[15px] font-semibold" style={{ color: palettes[v.palette].ink }}>{role.eyebrow ?? v.roles}</p>
        <h1 className="mt-3 max-w-[900px] font-ks-display text-[44px] font-bold leading-[1.02] tracking-[-0.048em] sm:text-[64px] lg:text-[76px]">
          {role.h1.split(role.highlight).flatMap((part, i) => (i === 0 ? [part] : [<Highlight key={i}>{role.highlight}</Highlight>, part]))}
        </h1>
        <p className="mt-6 max-w-[760px] text-lg leading-[1.5] text-ks-soft md:text-xl">{role.lead}</p>
        <div id="role-hero-cta" className="mt-9 flex flex-col gap-3 sm:flex-row">
          <Cta href={needHref} variant="studio" size="lg" arrow>{CTA_LABEL}</Cta>
          <Cta href={ROUTES.freelance} size="lg" variant="secondary">Je suis freelance</Cta>
        </div>

        {/* En bref : définition et repères, en tête de page pour être cités tels quels */}
        <aside aria-label="En bref" className="mt-12 grid gap-6 rounded-[24px] border border-[rgba(20,19,18,0.06)] bg-white p-6 shadow-ks-card md:grid-cols-[1.4fr_1fr] md:gap-10 md:p-8">
          <div>
            <p className="font-ks-mono text-[11px] uppercase tracking-[0.14em] text-ks-subtle">En bref</p>
            <p className="mt-3 text-[16px] leading-[1.6] text-ks-ink-2">{role.summary}</p>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-[14px] md:grid-cols-1 lg:grid-cols-2">
            <div><dt className="text-ks-subtle">Budget indicatif</dt><dd className="mt-0.5 font-semibold">{role.rate[0]} – {role.rate[1]} € HT / jour</dd></div>
            <div><dt className="text-ks-subtle">Premier profil</dt><dd className="mt-0.5 font-semibold">Sous 48 h</dd></div>
            <div><dt className="text-ks-subtle">Formats</dt><dd className="mt-0.5 font-semibold">{FORMATS[role.vertical]}</dd></div>
            <div><dt className="text-ks-subtle">Mis à jour le</dt><dd className="mt-0.5 font-semibold"><time dateTime={ROLES_UPDATED}>{formatDate(ROLES_UPDATED)}</time></dd></div>
          </dl>
        </aside>
      </section>

      {/* Profils récents */}
      <Section id="profils" title={`Des profils ${role.role} qualifiés, prêts à démarrer`}>
        <p className="mt-4 max-w-[680px] text-[17px] leading-[1.55] text-ks-soft">
          Derniers profils inscrits sur Kistone, notés 4 ou 5 étoiles après entretien. Identités complètes communiquées lors de la mise en relation.
        </p>
        <ul className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {profiles.map((p) => <ProfileCard key={p.name} p={p} palette={v.palette} onPick={pickProfile} />)}
        </ul>
        <div id="role-profiles-cta" className="mt-8">
          <Cta href={needHref} arrow>{CTA_LABEL}</Cta>
        </div>
      </Section>

      {/* Chiffres clés */}
      <Section bolt="-left-24 -top-10 h-[300px] w-auto rotate-[-16deg]" title={`${v.id === "rpo" ? "Un recruteur" : "Un expert"} qualifié, avec la flexibilité du freelance`}>
        <dl className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {figures.map((f) => (
            <div key={f.label} className="rounded-[24px] bg-white p-6 shadow-ks-card">
              <dt className="sr-only">{f.label}</dt>
              <dd className="whitespace-nowrap font-ks-display text-[34px] font-bold tracking-[-0.04em] md:text-[40px]">{f.value}</dd>
              <dd className="mt-1 text-[15px] text-ks-soft">{f.label}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {/* Quand recruter */}
      <Section title={`Quand faire appel à un ${role.role} ?`}>
        <ul className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {role.when.map((w, i) => (
            <li key={w.title} className="rounded-[24px] border border-[rgba(20,19,18,0.06)] bg-white p-6 shadow-ks-card">
              <span className="font-ks-display text-[28px] font-bold leading-none tracking-[-0.04em] text-ks-pink">0{i + 1}</span>
              <h3 className="mt-3 font-ks-display text-[21px] font-semibold tracking-[-0.02em]">{w.title}</h3>
              <p className="mt-2 text-[15px] leading-[1.55] text-ks-soft">{w.desc}</p>
            </li>
          ))}
        </ul>
      </Section>

      {/* FAQ */}
      <Section bolt="-left-10 bottom-0 h-[220px] w-auto rotate-[20deg]" title={`Tout savoir sur le ${role.role}`}>
        <div className="mt-8 max-w-[860px] divide-y divide-[rgba(20,19,18,0.08)] rounded-[24px] bg-white px-6 shadow-ks-card md:px-8">
          {role.faq.map((f, i) => (
            <details key={f.q} open={i === 0} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-ks-display text-[18px] font-semibold tracking-[-0.01em]">
                {f.q}
                <span className="text-ks-pink transition-transform group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="mt-3 text-[15px] leading-[1.6] text-ks-soft">{f.a}</p>
            </details>
          ))}
        </div>
      </Section>

      {/* Fiche métier : utile au référencement, repliée pour ne pas couper le parcours de l'acheteur */}
      <Section title={`${role.role}\u00a0: définition et fiche de poste`}>
        <details className="group mt-8 rounded-[24px] bg-white shadow-ks-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 font-ks-display text-[18px] font-semibold tracking-[-0.01em] md:px-8">
            Définition, missions, compétences clés et profil type
            <span className="text-ks-pink transition-transform group-open:rotate-45" aria-hidden="true">+</span>
          </summary>
          <div className="border-t border-[rgba(20,19,18,0.08)] px-6 pb-8 pt-6 md:px-8">
            <div className="max-w-[820px] space-y-4 text-[17px] leading-[1.65] text-ks-ink-2">
              {role.definition.map((p) => <p key={p}>{p}</p>)}
            </div>
            <div className="mt-8 grid gap-8 lg:grid-cols-2">
              <div>
                <h3 className="font-ks-display text-[22px] font-semibold tracking-[-0.02em]">Missions</h3>
                <ul className="mt-4 space-y-2.5 text-[15px] leading-[1.55] text-ks-ink-2">
                  {role.missions.map((m) => (
                    <li key={m} className="flex gap-2.5"><span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-ks-pink" aria-hidden="true" />{m}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-ks-display text-[22px] font-semibold tracking-[-0.02em]">Compétences clés</h3>
                <ul className="mt-4 space-y-2.5 text-[15px] leading-[1.55] text-ks-ink-2">
                  {role.skills.map((m) => (
                    <li key={m} className="flex gap-2.5"><span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-ks-pink" aria-hidden="true" />{m}</li>
                  ))}
                </ul>
                <h3 className="mt-7 font-ks-display text-[22px] font-semibold tracking-[-0.02em]">Profil type</h3>
                <p className="mt-3 text-[15px] leading-[1.55] text-ks-ink-2">{role.profile}</p>
              </div>
            </div>
          </div>
        </details>
      </Section>

      {/* Appel final et autres métiers */}
      <section id="role-final-cta" className="mx-auto mt-24 max-w-ks px-5 md:mt-32 md:px-8 xl:px-0">
        <div className="rounded-[32px] bg-ks-dark px-7 py-12 text-ks-dark-fg md:px-14 md:py-16">
          <h2 className="max-w-[720px] font-ks-display text-[32px] font-bold leading-[1.05] tracking-[-0.04em] md:text-[48px]">
            Votre {role.role} en quelques jours, pas en quelques mois.
          </h2>
          <div className="mt-8 flex flex-wrap gap-3">
            <Cta href={needHref} size="lg" arrow>{CTA_LABEL}</Cta>
            <Cta href={ROUTES.freelance} size="lg" variant="ghost-dark">Je suis {v.short} freelance</Cta>
          </div>
          <nav aria-label="Autres métiers" className="mt-12 border-t border-[rgba(245,241,234,0.12)] pt-6">
            <p className="font-ks-mono text-[11px] uppercase tracking-[0.14em] text-ks-dark-muted">Autres métiers</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {(role.vertical === "rpo" ? RPO_ROLE_PAGES : ROLE_PAGES).filter((r) => r.slug !== role.slug).map((r) => (
                <li key={r.slug}>
                  <SmartLink href={rolePath(r)} className="inline-flex h-9 items-center rounded-full border border-[rgba(245,241,234,0.22)] px-4 text-sm hover:bg-[rgba(245,241,234,0.08)]">
                    {r.role}
                  </SmartLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>
      <StickyCta href={needHref} label={CTA_LABEL} hideWhenVisible={["role-hero-cta", "role-profiles-cta", "role-final-cta"]} />
    </SiteLayout>
  );
}
