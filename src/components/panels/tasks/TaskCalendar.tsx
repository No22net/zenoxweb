"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { TASK_STATUS_LABELS, taskStatusColor, priorityColor, priorityLabel } from "@/lib/tasks-shared";
import { toFa } from "@/lib/format";
import { reopenTaskAction } from "@/app/actions/tasks";
import type { Task } from "@/lib/tasks";
import { emitError, emitPending, emitSuccess } from "@/lib/ui-feedback";

/**
 * نمای تقویم شمسی ماهانه‌ی تسک‌ها (فاز ۳) + بایگانی قابل‌کلیک (نسخه ۲.۵).
 * ماه شمسی با Intl (calendar: persian) محاسبه می‌شود — بدون کتابخانه‌ی جدید.
 * هر خانه‌ی روز، تسک‌هایی که ددلاین‌شان آن روز است را نشان می‌دهد.
 *
 * نسخه ۲.۵ — بایگانی: تسک‌های تمام‌شده/لغوشده بعد از ۲۴ ساعت از برد حذف
 * می‌شوند؛ با کلیک روی هر روزِ تقویم، آرشیو همان روز (تسک‌های تمام‌شده با
 * updatedAt همان روز) در پنل زیر تقویم باز می‌شود. بازگشایی فقط برای مالک.
 */
export default function TaskCalendar({ tasks, archivedTasks, isOwner }: { tasks: Task[]; archivedTasks: Task[]; isOwner: boolean }) {
  // امروز به‌صورت اجزای شمسی
  const todayFa = useMemo(() => {
    const parts = new Intl.DateTimeFormat("en-u-ca-persian", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return { y: Number(get("year").replace(/[^0-9]/g, "")), m: Number(get("month")), d: Number(get("day")) };
  }, []);

  const [view, setView] = useState({ y: todayFa.y, m: todayFa.m });
  // روز انتخاب‌شده برای نمایش بایگانی (faDay همان ماه view) — null = هیچ پنلی باز نیست
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  // بازگشایی تسک از بایگانی (فقط مالک) — startTransition برای اکشن سرور
  const [, startTransition] = useTransition();

  // نام ماه‌های شمسی
  const MONTH_NAMES = [
    "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
    "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
  ];
  const WEEKDAYS = ["ش", "ی", "د", "س", "چ", "پ", "ج"]; // شنبه تا جمعه

  // اول ماه شمسی view به میلادی: از روی روز ۱ ماه جاری به عقب/جلو می‌رویم
  // مرز زمانی ثابت برای محاسبات تقویم در طول عمر صفحه (بدون فراخوانی impure
  // داخل render/useMemo). مقدار فقط با مونتاژ صفحه ست می‌شود؛ برای تقویم
  // کافی است چون امروز در طول نشست به‌ندرت عوض می‌شود.
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const firstGregorian = useMemo(() => {
    // فاصله‌ی ماه‌ها از ماه فعلی
    let monthsDiff = (view.y - todayFa.y) * 12 + (view.m - todayFa.m);
    // تقریب: طول ماه شمسی ۳۰ روز؛ از امروز به اول ماه هدف. تا لحظه‌ی mount
    // (nowMs === null) از مبناي صفر استفاده می‌کنیم؛ فقط اولین رندر سرور است
    // که کمی جابه‌جا می‌شود و پس از hydration تصحیح می‌گردد.
    const base = nowMs ?? 0;
    const approx = new Date(base + monthsDiff * 30 * 24 * 3600 * 1000 - (todayFa.d - 1) * 24 * 3600 * 1000);
    // تصحیح با فرمت شمسی همان تاریخ
    for (let i = 0; i < 3; i++) {
      const parts = new Intl.DateTimeFormat("en-u-ca-persian", { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(approx);
      const get = (t: string) => Number((parts.find((p) => p.type === t)?.value ?? "0").replace(/[^0-9]/g, ""));
      const y = get("year"), m = get("month"), d = get("day");
      if (y === view.y && m === view.m && d === 1) break;
      // اختلاف روزها را جبران می‌کنیم
      const diff = (m - view.m) * 30 + (d - 1) + (y - view.y) * 365;
      approx.setDate(approx.getDate() - diff);
    }
    return approx;
  }, [view, todayFa, nowMs]);

  // ۴۲ خانه: از شنبه‌ی قبل یا همان اول ماه
  const cells = useMemo(() => {
    const list: { gregorian: Date; faDay: number; inMonth: boolean }[] = [];
    // روز هفته‌ی اول ماه (۰=شنبه در تقویم ما)
    const jsDay = firstGregorian.getDay(); // 0=Sun..6=Sat
    const startOffset = (jsDay + 1) % 7; // تبدیل به شنبه-محور
    const start = new Date(firstGregorian);
    start.setDate(start.getDate() - startOffset);
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const parts = new Intl.DateTimeFormat("en-u-ca-persian", { month: "numeric", day: "numeric" }).formatToParts(d);
      const get = (t: string) => Number((parts.find((p) => p.type === t)?.value ?? "0").replace(/[^0-9]/g, ""));
      const faM = get("month");
      const faD = get("day");
      list.push({ gregorian: d, faDay: faD, inMonth: faM === view.m });
    }
    return list;
  }, [firstGregorian, view]);

  // نگاشت تسک‌های فعال بر اساس روز شمسی ددلاین
  const tasksByFaDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.dueAt || t.parentTaskId) continue;
      const parts = new Intl.DateTimeFormat("en-u-ca-persian", { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(t.dueAt));
      const get = (k: string) => Number((parts.find((p) => p.type === k)?.value ?? "0").replace(/[^0-9]/g, ""));
      const key = `${get("year")}-${get("month")}-${get("day")}`;
      const arr = map.get(key) ?? [];
      arr.push(t);
      map.set(key, arr);
    }
    return map;
  }, [tasks]);

  // نگاشت تسک‌های آرشیوی بر اساس روز شمسی آخرین تغییر (updatedAt) — نسخه ۲.۵
  const archivedByFaDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of archivedTasks) {
      const parts = new Intl.DateTimeFormat("en-u-ca-persian", { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(t.updatedAt));
      const get = (k: string) => Number((parts.find((p) => p.type === k)?.value ?? "0").replace(/[^0-9]/g, ""));
      const key = `${get("year")}-${get("month")}-${get("day")}`;
      const arr = map.get(key) ?? [];
      arr.push(t);
      map.set(key, arr);
    }
    return map;
  }, [archivedTasks]);

  const isToday = (faDay: number) => view.y === todayFa.y && view.m === todayFa.m && faDay === todayFa.d;

  // تسک‌های آرشیو روز انتخاب‌شده
  const selectedKey = selectedDay !== null ? `${view.y}-${view.m}-${selectedDay}` : null;
  const selectedArchive = selectedKey ? (archivedByFaDay.get(selectedKey) ?? []) : [];

  function navigate(delta: number) {
    let m = view.m + delta;
    let y = view.y;
    if (m > 12) { m = 1; y++; }
    if (m < 1) { m = 12; y--; }
    setView({ y, m });
    setSelectedDay(null); // با تغییر ماه پنل بسته شود
  }

  return (
    <div className="space-y-4">
      <div className="glass card p-4">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => navigate(-1)} className="btn btn-ghost !px-3 !py-1.5 text-xs">ماه قبل</button>
            <button type="button" onClick={() => { setView(todayFa); setSelectedDay(null); }} className="btn btn-ghost !px-3 !py-1.5 text-xs">امروز</button>
            <button type="button" onClick={() => navigate(1)} className="btn btn-ghost !px-3 !py-1.5 text-xs">ماه بعد</button>
          </div>
          <h2 className="text-sm font-black text-[var(--text-primary)]">
            {MONTH_NAMES[view.m - 1]} {toFa(view.y)}
          </h2>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-1 text-[11px] font-bold text-[var(--text-tertiary)]">{w}</div>
          ))}
          {cells.map((c, i) => {
            const key = `${view.y}-${view.m}-${c.faDay}`;
            const dayTasks = c.inMonth ? (tasksByFaDay.get(key) ?? []) : [];
            const dayArchive = c.inMonth ? (archivedByFaDay.get(key) ?? []) : [];
            const isSelected = c.inMonth && selectedDay === c.faDay;
            return (
              <button
                key={i}
                type="button"
                disabled={!c.inMonth}
                onClick={() => c.inMonth && setSelectedDay((v) => (v === c.faDay ? null : c.faDay))}
                className={`min-h-[64px] rounded-lg border p-1 text-right transition ${
                  !c.inMonth
                    ? "cursor-default border-transparent opacity-30"
                    : isSelected
                      ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                      : isToday(c.faDay)
                        ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-raised)]/40 hover:border-[var(--border-strong)]"
                }`}
                title={dayArchive.length > 0 ? `${toFa(dayArchive.length)} تسک بایگانی‌شده در این روز` : undefined}
              >
                <span className={`text-[10px] font-bold ${isToday(c.faDay) ? "text-[var(--brand)] dark:text-indigo-400" : "text-[var(--text-tertiary)]"}`}>
                  {toFa(c.faDay)}
                </span>
                {dayArchive.length > 0 && (
                  <span className="mt-0.5 block text-center text-[8px] font-bold" aria-hidden>
                    🗄
                  </span>
                )}
                <div className="mt-0.5 space-y-0.5">
                  {dayTasks.slice(0, 3).map((t) => (
                    <div
                      key={t.id}
                      title={`${t.title} — ${TASK_STATUS_LABELS[t.status as keyof typeof TASK_STATUS_LABELS]}`}
                      className={`truncate rounded px-1 py-0.5 text-[9px] font-bold ${taskStatusColor(t.status)}`}
                    >
                      {t.title}
                    </div>
                  ))}
                  {dayTasks.length > 3 && (
                    <div className="text-[9px] text-[var(--text-tertiary)]">+{toFa(dayTasks.length - 3)} دیگر</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-[11px] leading-6 text-[var(--text-tertiary)]">
          تسک‌ها بر اساس ددلاین شمسی روی تقویم قرار می‌گیرند. برای جابه‌جایی، از تب «تخته وضعیت» استفاده کنید.
          نسخه ۲.۵ — تسک‌های تمام‌شده بعد از ۲۴ ساعت از برد به بایگانی می‌روند؛
          <span className="font-bold text-[var(--text-secondary)]"> روی روزهای دارای 🗄 کلیک کنید</span> تا آرشیو همان روز را ببینید.
        </p>
      </div>

      {/* پنل بایگانی روز انتخاب‌شده */}
      {selectedDay !== null && (
        <div className="glass card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-black text-[var(--text-primary)]">
              بایگانی {MONTH_NAMES[view.m - 1]} {toFa(selectedDay)}
              <span className="mr-2 text-[11px] font-bold text-[var(--text-tertiary)]">({toFa(selectedArchive.length)} تسک)</span>
            </h3>
            <button type="button" onClick={() => setSelectedDay(null)} className="btn btn-ghost !px-2.5 !py-1 text-[11px]">بستن</button>
          </div>
          {selectedArchive.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--text-tertiary)]">
              هیچ تسک بایگانی‌شده‌ای برای این روز ثبت نشده است.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {selectedArchive.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${taskStatusColor(t.status)}`}>
                    {TASK_STATUS_LABELS[t.status as keyof typeof TASK_STATUS_LABELS] ?? t.status}
                  </span>
                  <p className="min-w-0 flex-1 truncate text-xs font-bold text-[var(--text-primary)]">{t.title}</p>
                  <span className={`rounded-full border px-1.5 py-0.5 text-[9px] ${priorityColor(t.priority)}`}>{priorityLabel(t.priority)}</span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        emitPending("در حال بازگشایی تسک از بایگانی...");
                        startTransition(async () => {
                          const res = await reopenTaskAction(t.id);
                          if (res.ok) emitSuccess("تسک به برد بازگشت.");
                          else emitError(res.error ?? "بازگشایی تسک انجام نشد.");
                        });
                      }}
                      className="btn btn-ghost !px-2 !py-0.5 text-[10px]"
                    >
                      بازگشایی به برد
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
