import { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check, FileText, Receipt, ArrowLeft, MessageSquare, ChevronLeft, ChevronRight, Download, TrendingUp, Clock, AlertCircle, Euro } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { supabase } from "@/integrations/supabase/client";
import { getFrenchHolidays, getFrenchHolidayName } from "@/lib/frenchHolidays";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ADMIN_TIMESHEET_STATUS, type TimesheetExpense, type TimesheetSignature } from "@/lib/cra";
import { frDate } from "@/components/platform/admin/adv";
import {
  AdminApproveDialog,
  ExpensesSection,
  FrozenRatesSection,
  SignatureSection,
  type TimesheetRates,
} from "@/components/platform/admin/TimesheetValidationSections";

interface AdminTimesheet {
  id: string;
  month: number;
  year: number;
  total_days: number;
  status: string;
  submitted_at: string | null;
  client_reviewed_at: string | null;
  admin_invoiced_at: string | null;
  need_id: string;
  recruiter_profile_id: string;
  recruiter_name: string;
  client_name: string;
  job_title: string;
  /** TJM client de la mission (montant facturé) */
  tjm: number | null;
  /** Marge par jour de la mission (TJM client − TJM freelance) */
  margin_per_day: number;
  freelancer_comment: string | null;
  client_comment: string | null;
  rejection_reason: string | null;
  recruitments_count: number;
  signed_at: string | null;
  approval_method: "otp_email" | "admin" | null;
  client_reminded_at: string | null;
}

const MONTH_NAMES = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const WEEKDAY_NAMES = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

const STATUS_LABELS = ADMIN_TIMESHEET_STATUS;

const getDaysInMonth = (month: number, year: number) => new Date(year, month, 0).getDate();
const getFirstDayOfWeek = (month: number, year: number) => {
  const d = new Date(year, month - 1, 1).getDay();
  return d === 0 ? 6 : d - 1;
};
const isWeekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6;

// Montants d'un CRA : figés à la validation si disponibles, sinon calculés depuis la mission.
const clientAmountOf = (t: AdminTimesheet, r?: TimesheetRates) =>
  r ? Number(r.client_amount) : t.tjm ? t.total_days * t.tjm : 0;
const marginOf = (t: AdminTimesheet, r?: TimesheetRates) =>
  r ? Number(r.client_amount) - Number(r.freelance_amount) : t.total_days * t.margin_per_day;

/** Facture client vivante d'un CRA (brouillon ou émise). */
interface TimesheetInvoice { number: string | null; status: string }

const AdminTimesheetsPanel = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState<Record<string, TimesheetInvoice>>({});
  const [preparing, setPreparing] = useState(false);
  const [timesheets, setTimesheets] = useState<AdminTimesheet[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [selectedTs, setSelectedTs] = useState<AdminTimesheet | null>(null);
  const [days, setDays] = useState<Record<string, number>>({});
  const [rates, setRates] = useState<Record<string, TimesheetRates>>({});
  const [expenses, setExpenses] = useState<TimesheetExpense[]>([]);
  const [signature, setSignature] = useState<TimesheetSignature | null>(null);

  const holidays = useMemo(() => getFrenchHolidays(selectedTs?.year || selectedYear), [selectedTs?.year, selectedYear]);

  useEffect(() => { loadTimesheets(); }, []);

  const loadTimesheets = async () => {
    const { data: ts } = await supabase
      .from("timesheets" as any)
      .select("*")
      .order("year", { ascending: false })
      .order("month", { ascending: false });

    if (!ts || ts.length === 0) { setLoading(false); return; }

    const profileIds = [...new Set((ts as any[]).map((t: any) => t.recruiter_profile_id))];
    const { data: profiles } = await supabase
      .from("recruiter_profiles")
      .select("id, first_name, last_name")
      .in("id", profileIds);

    const profileMap: Record<string, { name: string }> = {};
    (profiles || []).forEach((p) => { profileMap[p.id] = { name: `${p.first_name} ${p.last_name}` }; });

    const missionIds = [...new Set((ts as any[]).map((t: any) => t.mission_id).filter(Boolean))];
    const { data: missionRows } = await supabase
      .from("missions")
      .select("id, client_tjm, recruiter_tjm")
      .in("id", missionIds);
    const missionMap: Record<string, { client_tjm: number; recruiter_tjm: number }> = {};
    (missionRows || []).forEach((m: any) => { missionMap[m.id] = m; });

    const needIds = [...new Set((ts as any[]).map((t: any) => t.need_id))];
    const { data: needs } = await supabase
      .from("client_needs" as any)
      .select("id, job_title, company_name")
      .in("id", needIds);

    const needMap: Record<string, { job_title: string; company_name: string }> = {};
    (needs as any[] || []).forEach((n: any) => { needMap[n.id] = { job_title: n.job_title, company_name: n.company_name }; });

    // Montants figés (admin uniquement) ; absents tant que la migration n'est pas appliquée.
    const { data: rateRows } = await supabase.from("timesheet_rates" as never).select("*");
    const rateMap: Record<string, TimesheetRates> = {};
    ((rateRows as TimesheetRates[] | null) || []).forEach((r) => { rateMap[r.timesheet_id] = r; });
    setRates(rateMap);

    // Factures client vivantes (numéro affiché sur les CRA facturés)
    const { data: invRows } = await supabase
      .from("client_invoices" as never)
      .select("timesheet_id, number, status")
      .eq("kind", "invoice")
      .neq("status", "cancelled");
    const invMap: Record<string, TimesheetInvoice> = {};
    ((invRows as (TimesheetInvoice & { timesheet_id: string | null })[] | null) || []).forEach((i) => {
      if (i.timesheet_id) invMap[i.timesheet_id] = { number: i.number, status: i.status };
    });
    setInvoices(invMap);

    const list: AdminTimesheet[] = (ts as any[]).map((t: any) => ({
      ...t,
      recruiter_name: profileMap[t.recruiter_profile_id]?.name || "Inconnu",
      tjm: missionMap[t.mission_id]?.client_tjm ?? null,
      margin_per_day: missionMap[t.mission_id] ? missionMap[t.mission_id].client_tjm - missionMap[t.mission_id].recruiter_tjm : 0,
      client_name: needMap[t.need_id]?.company_name || "Inconnu",
      job_title: needMap[t.need_id]?.job_title || "Mission",
    }));

    setTimesheets(list);
    setLoading(false);
    return list;
  };

  const goToInvoices = () => navigate("/dashboard?tab=invoices&view=clients");

  // Brouillon de facture depuis les taux figés ; l'émission se fait depuis l'onglet Factures.
  const handlePrepareInvoice = async (tsId: string) => {
    setPreparing(true);
    const { error } = await supabase.rpc("create_invoice_draft" as never, { _timesheet_id: tsId } as never);
    setPreparing(false);
    if (error) {
      toast({ title: "Préparation impossible", description: error.message, variant: "destructive" });
      return;
    }
    setInvoices((prev) => ({ ...prev, [tsId]: { number: null, status: "draft" } }));
    toast({
      title: "Brouillon créé, à émettre depuis Factures",
      action: <ToastAction altText="Ouvrir les factures" onClick={goToInvoices}>Factures</ToastAction>,
    });
  };

  const handleSelectTs = async (ts: AdminTimesheet) => {
    setSelectedTs(ts);
    setExpenses([]);
    setSignature(null);
    const [{ data }, { data: expenseRows }, { data: sigRows }] = await Promise.all([
      supabase.from("timesheet_days" as never).select("day_date, value").eq("timesheet_id" as never, ts.id as never),
      supabase
        .from("timesheet_expenses" as never)
        .select("*")
        .eq("timesheet_id" as never, ts.id as never)
        .order("expense_date" as never, { ascending: true }),
      supabase
        .from("timesheet_signatures" as never)
        .select("signer_name, signer_email, method, signed_at, document_sha256, certificate")
        .eq("timesheet_id" as never, ts.id as never)
        .limit(1),
    ]);

    const dayMap: Record<string, number> = {};
    (data as any[] || []).forEach((d: any) => { dayMap[d.day_date] = Number(d.value); });
    setDays(dayMap);
    setExpenses((expenseRows as TimesheetExpense[] | null) || []);
    setSignature(((sigRows as TimesheetSignature[] | null) || [])[0] ?? null);
  };

  // Après une validation de secours : liste et détail rechargés (statut, signature, montants figés).
  const handleAdminApproved = async () => {
    const list = await loadTimesheets();
    const fresh = list?.find((t) => t.id === selectedTs?.id);
    if (fresh) await handleSelectTs(fresh);
  };

  // Lien profond ?ts=<id> (depuis le détail d'une mission) : ouvre ce CRA, puis retire le paramètre.
  const [searchParams, setSearchParams] = useSearchParams();
  const tsParam = searchParams.get("ts");
  useEffect(() => {
    if (!tsParam || loading) return;
    const target = timesheets.find((t) => t.id === tsParam);
    if (target) {
      setSelectedMonth(target.month);
      setSelectedYear(target.year);
      handleSelectTs(target);
    } else {
      toast({ title: "CRA introuvable", description: "Il a peut-être été supprimé.", variant: "destructive" });
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("ts");
      return next;
    }, { replace: true });
    // handleSelectTs et toast sont recréés à chaque rendu ; seul le paramètre compte ici.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tsParam, loading, timesheets, setSearchParams]);

  // CSV Export
  const handleExportCSV = () => {
    const rows = filtered.map((ts) => ({
      Freelance: ts.recruiter_name,
      Mission: ts.job_title,
      Client: ts.client_name,
      Mois: `${MONTH_NAMES[ts.month - 1]} ${ts.year}`,
      Jours: ts.total_days,
      TJM: ts.tjm || "",
      "Montant HT": rates[ts.id] || ts.tjm ? clientAmountOf(ts, rates[ts.id]) : "",
      Recrutements: ts.recruitments_count || 0,
      Statut: STATUS_LABELS[ts.status]?.label || ts.status,
      "Commentaire freelance": ts.freelancer_comment || "",
      "Commentaire client": ts.client_comment || "",
    }));

    if (rows.length === 0) return;

    const headers = Object.keys(rows[0]);
    const csv = [
      headers.join(";"),
      ...rows.map((r) => headers.map((h) => `"${String((r as any)[h]).replace(/"/g, '""')}"`).join(";")),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `CRA_${MONTH_NAMES[selectedMonth - 1]}_${selectedYear}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // KPIs
  const monthTimesheets = timesheets.filter((t) => t.month === selectedMonth && t.year === selectedYear);
  const kpis = useMemo(() => {
    const total = monthTimesheets.length;
    const submitted = monthTimesheets.filter((t) => ["submitted", "client_approved", "client_rejected", "admin_invoiced"].includes(t.status)).length;
    const pending = monthTimesheets.filter((t) => t.status === "submitted").length;
    const invoiced = monthTimesheets.filter((t) => t.status === "admin_invoiced");
    const caInvoiced = invoiced.reduce((sum, t) => sum + clientAmountOf(t, rates[t.id]), 0);
    const caTotal = monthTimesheets.reduce((sum, t) => sum + clientAmountOf(t, rates[t.id]), 0);
    const submissionRate = total > 0 ? Math.round((submitted / total) * 100) : 0;
    const totalRecruitments = monthTimesheets.reduce((sum, t) => sum + (t.recruitments_count || 0), 0);
    const marginTotal = monthTimesheets.reduce((sum, t) => sum + marginOf(t, rates[t.id]), 0);
    const marginInvoiced = invoiced.reduce((sum, t) => sum + marginOf(t, rates[t.id]), 0);

    return { total, submitted, pending, caInvoiced, caTotal, submissionRate, totalRecruitments, marginTotal, marginInvoiced };
  }, [monthTimesheets, rates]);

  const availableYears = [...new Set(timesheets.map((t) => t.year))].sort((a, b) => b - a);
  if (availableYears.length === 0) availableYears.push(new Date().getFullYear());

  const filtered = timesheets
    .filter((t) => filter === "all" || t.status === filter)
    .filter((t) => t.month === selectedMonth && t.year === selectedYear);

  if (loading) return <div className="py-8 text-center text-muted-foreground">Chargement des CRA...</div>;

  // Detail view
  if (selectedTs) {
    const { month, year } = selectedTs;
    const daysInMonth = getDaysInMonth(month, year);
    const firstDay = getFirstDayOfWeek(month, year);
    const selectedRates = rates[selectedTs.id];
    const validated = selectedTs.status === "client_approved" || selectedTs.status === "admin_invoiced";
    const validatedAt = signature?.signed_at ?? selectedTs.signed_at;
    const validationLine = !validated || !validatedAt
      ? null
      : (signature?.method ?? selectedTs.approval_method) === "admin"
      ? `Validé par l'administration le ${frDate(validatedAt)}`
      : signature
      ? `Signé par ${signature.signer_name} le ${frDate(validatedAt)}`
      : null;

    return (
      <div>
        <Button variant="ghost" size="sm" className="mb-4 -ml-2 gap-1" onClick={() => setSelectedTs(null)}>
          <ArrowLeft className="h-4 w-4" /> Retour à la liste
        </Button>

        <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-lg font-semibold">{selectedTs.recruiter_name}</h3>
              <p className="text-sm text-muted-foreground">
                {selectedTs.job_title} — {selectedTs.client_name} · {MONTH_NAMES[month - 1]} {year}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex flex-col items-start gap-1 sm:items-end">
                <Badge className={STATUS_LABELS[selectedTs.status]?.color || ""}>
                  {STATUS_LABELS[selectedTs.status]?.label || selectedTs.status}
                </Badge>
                {validationLine && <p className="text-xs text-muted-foreground">{validationLine}</p>}
              </div>
              <div className="text-right">
                <div className="text-lg font-bold">{selectedTs.total_days}j</div>
                {(selectedRates || selectedTs.tjm) && (
                  <div className="text-xs text-muted-foreground">
                    {clientAmountOf(selectedTs, selectedRates).toLocaleString("fr-FR")} € HT
                  </div>
                )}
              </div>
            </div>
          </div>

          <TooltipProvider>
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {WEEKDAY_NAMES.map((d) => (
                <div key={d} className="pb-1 text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
                  {d}
                </div>
              ))}
              {Array.from({ length: firstDay }).map((_, i) => <div key={`e-${i}`} />)}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1;
                const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                const date = new Date(year, month - 1, dayNum);
                const weekend = isWeekend(date);
                const isHoliday = holidays.has(dateStr);
                const holidayName = isHoliday ? getFrenchHolidayName(dateStr) : null;
                const isOff = weekend || isHoliday;
                const value = days[dateStr] || 0;

                const cell = (
                  <div
                    key={dayNum}
                    className={`relative flex aspect-square flex-col items-center justify-center rounded-lg border text-sm font-medium sm:text-base ${
                      isOff
                        ? "border-transparent bg-muted/40 text-muted-foreground/40"
                        : value === 1
                        ? "border-primary-ink bg-primary/15 text-primary-ink ring-1 ring-primary-ink/30"
                        : value === 0.5
                        ? "border-accent bg-accent/15 text-accent-foreground ring-1 ring-accent/30"
                        : "border-border bg-card text-foreground"
                    }`}
                  >
                    <span>{dayNum}</span>
                    {value > 0 && (
                      <span className="absolute bottom-0.5 text-[8px] sm:text-[9px] font-semibold">
                        {value === 1 ? "1j" : "½j"}
                      </span>
                    )}
                    {isHoliday && !weekend && (
                      <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-destructive/60" />
                    )}
                  </div>
                );

                if (holidayName) {
                  return (
                    <Tooltip key={dayNum}>
                      <TooltipTrigger asChild>{cell}</TooltipTrigger>
                      <TooltipContent side="top"><p className="text-xs">{holidayName}</p></TooltipContent>
                    </Tooltip>
                  );
                }
                return cell;
              })}
            </div>
          </TooltipProvider>

          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-primary-ink bg-primary/15" /> Journée complète
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-accent bg-accent/15" /> Demi-journée
            </span>
            <span className="flex items-center gap-1.5">
              <span className="relative h-3 w-3 rounded bg-muted/40"><span className="absolute top-0 right-0 h-1.5 w-1.5 rounded-full bg-destructive/60" /></span> Jour férié
            </span>
          </div>

          {/* Comments */}
          <div className="mt-6 space-y-3 border-t border-border pt-4">
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <MessageSquare className="h-4 w-4" /> Commentaires de mission
            </h4>

            {selectedTs.freelancer_comment ? (
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="mb-1 text-xs font-semibold text-muted-foreground">Freelance</p>
                <p className="text-sm">{selectedTs.freelancer_comment}</p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">Aucun commentaire freelance</p>
            )}

            {selectedTs.client_comment ? (
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="mb-1 text-xs font-semibold text-muted-foreground">Client</p>
                <p className="text-sm">{selectedTs.client_comment}</p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">Aucun commentaire client</p>
            )}

           {selectedTs.rejection_reason && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                <p className="mb-1 text-xs font-semibold text-destructive">Motif de refus</p>
                <p className="text-sm text-destructive">{selectedTs.rejection_reason}</p>
              </div>
            )}

            {selectedTs.recruitments_count > 0 && (
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="mb-1 text-xs font-semibold text-muted-foreground">Recrutements déclarés</p>
                <p className="text-sm font-bold">{selectedTs.recruitments_count}</p>
              </div>
            )}
          </div>

          {signature && <SignatureSection timesheetId={selectedTs.id} signature={signature} />}
          {selectedRates && <FrozenRatesSection rates={selectedRates} />}
          <ExpensesSection expenses={expenses} />

          {selectedTs.status === "submitted" && (
            <div className="mt-4 flex justify-end">
              <AdminApproveDialog timesheetId={selectedTs.id} onApproved={handleAdminApproved} />
            </div>
          )}

          {selectedTs.status === "client_approved" && (
            <div className="mt-4 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end">
              {invoices[selectedTs.id] ? (
                <>
                  <p className="text-sm text-muted-foreground">Brouillon de facture prêt, à émettre.</p>
                  <Button size="sm" variant="outline" className="gap-2" onClick={goToInvoices}>
                    <Receipt className="h-4 w-4" /> Ouvrir dans Factures
                  </Button>
                </>
              ) : (
                <Button size="sm" className="gap-2" disabled={preparing} onClick={() => handlePrepareInvoice(selectedTs.id)}>
                  <Receipt className="h-4 w-4" /> {preparing ? "Préparation…" : "Préparer la facture"}
                </Button>
              )}
            </div>
          )}

          {selectedTs.status === "admin_invoiced" && invoices[selectedTs.id]?.number && (
            <div className="mt-4 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end">
              <p className="text-sm text-muted-foreground">
                Facture <span className="font-medium text-foreground">{invoices[selectedTs.id].number}</span>
              </p>
              <Button size="sm" variant="outline" className="gap-2" onClick={goToInvoices}>
                <Receipt className="h-4 w-4" /> Voir dans Factures
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // List view
  return (
    <div>
      {/* KPI Cards */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-6">
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <TrendingUp className="h-3.5 w-3.5" /> CA mensuel
          </div>
          <p className="mt-1 text-xl font-bold">{kpis.caTotal.toLocaleString("fr-FR")} €</p>
          {kpis.caInvoiced > 0 && (
            <p className="text-[10px] text-muted-foreground">{kpis.caInvoiced.toLocaleString("fr-FR")} € facturé</p>
          )}
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Euro className="h-3.5 w-3.5" /> Marge
          </div>
          <p className="mt-1 text-xl font-bold">{kpis.marginTotal.toLocaleString("fr-FR")} €</p>
          {kpis.marginInvoiced > 0 && (
            <p className="text-[10px] text-muted-foreground">{kpis.marginInvoiced.toLocaleString("fr-FR")} € facturé</p>
          )}
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <FileText className="h-3.5 w-3.5" /> CRA total
          </div>
          <p className="mt-1 text-xl font-bold">{kpis.total}</p>
          <p className="text-[10px] text-muted-foreground">{kpis.submitted} soumis</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5" /> En attente
          </div>
          <p className="mt-1 text-xl font-bold">{kpis.pending}</p>
          <p className="text-[10px] text-muted-foreground">à valider par client</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <AlertCircle className="h-3.5 w-3.5" /> Taux soumission
          </div>
          <p className="mt-1 text-xl font-bold">{kpis.submissionRate}%</p>
          <p className="text-[10px] text-muted-foreground">des CRA soumis</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Check className="h-3.5 w-3.5" /> Recrutements
          </div>
          <p className="mt-1 text-xl font-bold">{kpis.totalRecruitments}</p>
          <p className="text-[10px] text-muted-foreground">ce mois</p>
        </div>
      </div>

      {/* Filters + month selector */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {[
            { key: "all", label: "Tous" },
            { key: "submitted", label: "Soumis" },
            { key: "client_approved", label: "Validés" },
            { key: "client_rejected", label: "Refusés" },
            { key: "admin_invoiced", label: "Facturés" },
          ].map((f) => (
            <Button key={f.key} variant={filter === f.key ? "default" : "outline"} size="sm" onClick={() => setFilter(f.key)}>
              {f.label}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={handleExportCSV} disabled={filtered.length === 0}>
            <Download className="h-3.5 w-3.5" /> CSV
          </Button>

          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
            if (selectedMonth === 1) { setSelectedMonth(12); setSelectedYear(selectedYear - 1); }
            else setSelectedMonth(selectedMonth - 1);
          }}>
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}>
            <SelectTrigger className="h-8 w-[130px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONTH_NAMES.map((m, i) => (
                <SelectItem key={i} value={String(i + 1)}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}>
            <SelectTrigger className="h-8 w-[90px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableYears.map((y) => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
            if (selectedMonth === 12) { setSelectedMonth(1); setSelectedYear(selectedYear + 1); }
            else setSelectedMonth(selectedMonth + 1);
          }}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-12">
          <FileText className="mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-muted-foreground">Aucun CRA pour {MONTH_NAMES[selectedMonth - 1]} {selectedYear}.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ts) => (
            <button
              key={ts.id}
              onClick={() => handleSelectTs(ts)}
              className="w-full rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-accent/5"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{ts.recruiter_name}</span>
                    <Badge className={STATUS_LABELS[ts.status]?.color || ""}>
                      {STATUS_LABELS[ts.status]?.label || ts.status}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {ts.job_title} — {ts.client_name}
                  </p>
                  {ts.status === "admin_invoiced" && invoices[ts.id]?.number && (
                    <p className="mt-0.5 text-xs text-muted-foreground">Facture {invoices[ts.id].number}</p>
                  )}
                  {ts.status === "client_approved" && invoices[ts.id]?.status === "draft" && (
                    <p className="mt-0.5 text-xs text-muted-foreground">Brouillon de facture à émettre</p>
                  )}
                  {ts.status === "submitted" && ts.client_reminded_at && (
                    <p className="mt-0.5 text-xs text-muted-foreground">Relancé le {frDate(ts.client_reminded_at)}</p>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-lg font-bold">{ts.total_days}j</div>
                    {(rates[ts.id] || ts.tjm) && (
                      <div className="text-xs text-muted-foreground">
                        {clientAmountOf(ts, rates[ts.id]).toLocaleString("fr-FR")} € HT
                      </div>
                    )}
                  </div>
                  {ts.recruitments_count > 0 && (
                    <Badge variant="secondary" className="text-xs">{ts.recruitments_count} recr.</Badge>
                  )}
                  {(ts.freelancer_comment || ts.client_comment) && (
                    <MessageSquare className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default AdminTimesheetsPanel;
