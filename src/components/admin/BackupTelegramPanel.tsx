"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import FeedbackForm from "@/components/admin/FeedbackForm";
import {
  generateBackupTelegramCodeAction,
  revokeBackupTelegramRecipientAction,
  runManualTelegramBackupAction,
  saveBackupTelegramSettingsAction,
} from "@/app/actions/admin";
import { backupStatusLabelFa } from "@/lib/backup-delivery-policy";
import { emitError, emitSuccess } from "@/lib/ui-feedback";
import { toFa } from "@/lib/format";

export type BackupTelegramStaffRow = {
  userId: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  verified: boolean;
  telegramUsername: string;
  /** از قبل با faDateTime فرمت شده — کلاینت نیازی به پارس تاریخ ندارد. */
  codeExpiresAt: string;
  lastSentAt: string;
  lastStatus: string;
  lastError: string;
};

type Props = {
  token: string;
  botUsername: string;
  enabled: boolean;
  rows: BackupTelegramStaffRow[];
  maxMb: number;
};

function roleLabel(role: string): string {
  return role === "OWNER" ? "مالک" : role === "SUPPORT" ? "پشتیبانی" : "ادمین";
}

function formatExpiry(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(
      new Date(iso),
    );
  } catch {
    return iso;
  }
}

export default function BackupTelegramPanel({ token, botUsername, enabled, rows, maxMb }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [codes, setCodes] = useState<Record<string, { code: string; expiresAt: string }>>({});

  const verifiedCount = rows.filter((row) => row.verified).length;

  function generateCode(userId: string) {
    if (pending) return;
    const formData = new FormData();
    formData.set("userId", userId);
    startTransition(async () => {
      const result = await generateBackupTelegramCodeAction(formData);
      if (!result.ok) {
        emitError(result.error);
        return;
      }
      setCodes((current) => ({ ...current, [userId]: result }));
      emitSuccess("کد تأیید ساخته شد؛ فقط یک‌بار نمایش داده می‌شود.");
      router.refresh();
    });
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      emitSuccess("کد تأیید کپی شد.");
    } catch {
      emitError("کپی خودکار ممکن نشد؛ کد را دستی انتخاب و کپی کنید.");
    }
  }

  return (
    <section className="glass card space-y-4 p-6">
      <div>
        <h2 className="text-sm font-bold text-[var(--text-primary)]">ربات تلگرام بک‌آپ و اعلان‌ها</h2>
        <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
          یک بات جدا از بات اطلاع‌رسانی سفارش بسازید و فقط توکن BotFather را اینجا ذخیره کنید.
          هر عضو تیم با کد یک‌بارمصرف، چت خصوصی خود را تأیید می‌کند؛ از آن پس ZIP بک‌آپ دوره‌ای
          (با همان بازه‌ی ایمیل) و همه‌ی اعلان‌های پنل — سفارش، پشتیبانی، تماس، قرارداد و امنیت —
          را در همان لحظه دریافت می‌کند. اعلان‌های لحظه‌ای مستقل از گزینه‌ی ارسال دوره‌ای هستند.
        </p>
        <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-bold">
          <span
            className={`rounded-full px-3 py-1 ${
              botUsername
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                : "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
            }`}
          >
            {botUsername ? `متصل: @${botUsername}` : "بات متصل نشده"}
          </span>
          <span className="rounded-full bg-[var(--glass-soft-bg)] px-3 py-1 text-[var(--text-primary)]">
            گیرنده‌ی تأییدشده: {toFa(verifiedCount)}
          </span>
          <span className="rounded-full bg-[var(--glass-soft-bg)] px-3 py-1 text-[var(--text-primary)]">
            سقف فایل: {toFa(maxMb)}MB
          </span>
        </div>
      </div>

      <FeedbackForm
        action={saveBackupTelegramSettingsAction}
        label="ذخیره تنظیمات ربات بک‌آپ"
        className="space-y-3"
      >
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="backupTelegramEnabled"
            name="backupTelegramEnabled"
            defaultChecked={enabled}
            className="h-4 w-4"
          />
          <label htmlFor="backupTelegramEnabled" className="text-xs font-bold text-[var(--text-primary)]">
            ارسال بک‌آپ دوره‌ای به تلگرام فعال باشد
          </label>
        </div>
        <div>
          <label className="label" htmlFor="backupTelegramBotToken">
            توکن بات (از BotFather)
          </label>
          <input
            id="backupTelegramBotToken"
            name="backupTelegramBotToken"
            type="password"
            className="input"
            dir="ltr"
            defaultValue={token}
            autoComplete="new-password"
            spellCheck={false}
            placeholder="123456789:AA..."
          />
          <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
            توکن فقط در دیتابیس ذخیره می‌شود. با ذخیره، اتصال با getMe بررسی و وبهوک قبلی (اگر
            وجود داشته باشد) برای فعال‌شدن دریافت پیام حذف می‌شود. تغییر توکن، همه‌ی اتصال‌های
            قبلی را باطل می‌کند.
          </p>
        </div>
        <button type="submit" className="btn btn-primary">
          ذخیره و اتصال ربات
        </button>
      </FeedbackForm>

      {!token ? (
        <p className="rounded-xl bg-amber-50 p-3 text-[11px] leading-6 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          برای ساخت کد تأیید، اول توکن بات را ذخیره کنید.
        </p>
      ) : null}

      <div className="rounded-xl bg-rose-50 p-3 text-[11px] leading-6 text-rose-700 dark:bg-rose-500/10 dark:text-rose-200">
        بک‌آپ ZIP شامل هش رمزها و توکن‌های حساس سایت است. کد تأیید را فقط به خود عضو بدهید و
        هرگز در گروه/کانال عمومی نفرستید. این بات فقط چت خصوصی را قبول می‌کند. فایل بزرگ‌تر از
        سقف، به‌صورت فقط‌دیتابیس ارسال می‌شود؛ برای نسخه‌ی کامل از دانلود پنل استفاده کنید.
      </div>

      <div className="space-y-2">
        {rows.map((row) => {
          const code = codes[row.userId];
          return (
            <div
              key={row.userId}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    {row.name}{" "}
                    <span className="font-normal text-[var(--text-tertiary)]">
                      — {roleLabel(row.role)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]" dir="ltr">
                    {row.email}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold">
                  {!row.isActive ? (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                      حساب غیرفعال
                    </span>
                  ) : row.verified ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      متصل{row.telegramUsername ? ` — @${row.telegramUsername}` : ""}
                    </span>
                  ) : row.codeExpiresAt ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                      کد فعال تا {row.codeExpiresAt}
                    </span>
                  ) : (
                    <span className="rounded-full bg-[var(--bg-raised)] px-2 py-0.5 text-[var(--text-tertiary)]">
                      بدون اتصال
                    </span>
                  )}
                </div>
              </div>

              {row.lastSentAt ? (
                <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
                  آخرین ارسال: {row.lastSentAt} — {backupStatusLabelFa(row.lastStatus)}
                  {row.lastError ? (
                    <span className="text-rose-600 dark:text-rose-300"> — {row.lastError}</span>
                  ) : null}
                </p>
              ) : null}

              <div className="mt-2 flex flex-wrap items-center gap-2">
                {row.verified ? (
                  <FeedbackForm action={revokeBackupTelegramRecipientAction} label="قطع اتصال تلگرام">
                    <input type="hidden" name="userId" value={row.userId} />
                    <button type="submit" className="text-xs font-bold text-rose-600 dark:text-rose-300">
                      قطع اتصال
                    </button>
                  </FeedbackForm>
                ) : (
                  <button
                    type="button"
                    onClick={() => generateCode(row.userId)}
                    disabled={pending || !botUsername || !row.isActive}
                    className="btn btn-ghost !px-3 !py-1 text-xs disabled:opacity-50"
                  >
                    {pending ? "در حال ساخت…" : "ساخت کد تأیید"}
                  </button>
                )}
                {!row.verified && row.codeExpiresAt ? (
                  <span className="text-[10px] text-[var(--text-tertiary)]">
                    ساخت کد تازه، کد قبلی را باطل می‌کند.
                  </span>
                ) : null}
              </div>

              {code ? (
                <div className="mt-2 rounded-xl border border-[var(--brand)]/30 bg-[var(--bg-raised)] p-3">
                  <p className="text-[11px] font-bold text-[var(--text-primary)]">
                    کد تأیید (فقط همین یک‌بار نمایش داده می‌شود):
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <code
                      dir="ltr"
                      className="rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5 text-sm font-black tracking-wider text-[var(--text-primary)]"
                    >
                      {code.code}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyCode(code.code)}
                      className="btn btn-ghost !px-3 !py-1 text-xs"
                    >
                      کپی
                    </button>
                  </div>
                  <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
                    تا {formatExpiry(code.expiresAt)} معتبر است. کد را به خود عضو بدهید تا در چت
                    خصوصی بات بفرستد تا اتصال تأیید شود.
                  </p>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-4">
        <FeedbackForm action={runManualTelegramBackupAction} label="ارسال بک‌آپ به تلگرام">
          <button
            type="submit"
            disabled={!botUsername || verifiedCount === 0}
            className="btn btn-ghost text-xs disabled:opacity-50"
          >
            ارسال بک‌آپ به تلگرام همین الان
          </button>
        </FeedbackForm>
        <p className="text-[10px] leading-5 text-[var(--text-tertiary)]">
          این ارسال مستقل از ایمیل است و وضعیت «آخرین اجرا»ی بک‌آپ را هم به‌روز می‌کند.
        </p>
      </div>
    </section>
  );
}
