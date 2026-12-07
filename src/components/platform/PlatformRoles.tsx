import Link from "next/link";
import { Reveal } from "@/components/motion/primitives";
import { SectionHead } from "@/components/editorial";
import { BACKLINK_HOST, BACKLINK_URL, CONTROL_HOST, CONTROL_URL, SITE_HOST } from "@/lib/ecosystem-urls";

/**
 * «کدام خدمت انسانی، کدام محصول نرم‌افزاری» — نسخه ۴.۰.۰ (فاز ۲)
 *
 * چرا این بخش؟
 *  - کاربر نباید حدس بزند که هر دامنه چه نقشی دارد. `zenoxweb.ir` محل خدمت
 *    انسانی تیم است؛ `zenoxctl.ir` و `zbacklink.ir` محصول نرم‌افزاری‌اند.
 *  - این متن «ساختار اکوسیستم» است، نه متن بازاریابی قابل‌تغییر؛ بنابراین
 *    به‌جای یک فیلد تازه در تنظیمات، از یک ساختار ثابت استفاده می‌کند که
 *    دامنه‌ها را از `lib/ecosystem-urls.ts` می‌خواند. با تغییر env، هم لینک
 *    و هم برچسب دامنه با هم عوض می‌شوند.
 *  - هیچ ادعای SSO مشترک بین سه دامنه این‌جا نیست: زنوکس‌وب و کنترل هویت
 *    مشترک دارند، بکلینک حساب مستقل با ورود پیامکی دارد.
 */

type Role = {
  name: string;
  domain: string;
  type: "خدمت انسانی" | "محصول نرم‌افزاری";
  text: string;
  href: string;
  external: boolean;
  cta: string;
  icon: string;
};

export default function PlatformRoles() {
  const roles: Role[] = [
    {
      name: "زنوکس‌وب",
      domain: SITE_HOST,
      type: "خدمت انسانی",
      text: "تیم و نقطه‌ی ورود اصلی: طراحی و توسعه‌ی سایت، سئو، هویت بصری، بنر، اتوماسیون و پشتیبانی. هر پروژه با آدم‌ها اجرا می‌شود، نه با یک پنل.",
      href: "/services",
      external: false,
      cta: "دیدن خدمات تیم",
      icon: "groups",
    },
    {
      name: "زنوکس کنترل",
      domain: CONTROL_HOST,
      type: "محصول نرم‌افزاری",
      text: "پنل زیرساخت پروژه‌ها: پایش دسترس‌پذیری، دیپلوی، بک‌آپ و هشدار. کاری که پنل خودکار انجام می‌دهد، جای پشتیبانی انسانی را نمی‌گیرد؛ مکمل آن است.",
      href: CONTROL_URL,
      external: true,
      cta: "دیدن زنوکس کنترل",
      icon: "monitor_heart",
    },
    {
      name: "زنوکس بکلینک",
      domain: BACKLINK_HOST,
      type: "محصول نرم‌افزاری",
      text: "پلتفرم پروفایل و انتشار محتوا: صفحه‌ی عمومی، مقاله در وبلاگ تیم و لینک قابل‌پایش پس از تأیید مالکیت. حسابش مستقل و ورودش با کد پیامکی است.",
      href: BACKLINK_URL,
      external: true,
      cta: "دیدن زنوکس بکلینک",
      icon: "query_stats",
    },
  ];

  return (
    <section className="space-y-6">
      <Reveal>
        <SectionHead
          title="کدام خدمت انسانی، کدام محصول نرم‌افزاری؟"
          subtitle="سه دامنه داریم، اما نقش‌شان یکی نیست. این تفکیک جلوی انتظار اشتباه را می‌گیرد."
        />
      </Reveal>
      <div className="grid gap-4 md:grid-cols-3">
        {roles.map((role, index) => {
          const body = (
            <>
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-full border border-[var(--border-subtle)] text-[var(--brand)]">
                  <span className="material-symbols text-xl" aria-hidden>{role.icon}</span>
                </span>
                <span className="rounded-full border border-[var(--border-subtle)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)]">
                  {role.type}
                </span>
              </div>
              <p className="mt-3 text-sm font-black text-[var(--text-primary)]">{role.name}</p>
              <p dir="ltr" className="mt-1 truncate text-right font-mono text-[11px] text-[var(--text-tertiary)]">
                {role.domain}
              </p>
              <p className="mt-2 flex-1 text-[12px] leading-7 text-[var(--text-secondary)]">{role.text}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand)]">
                {role.cta}
                <span className="material-symbols text-sm" aria-hidden>
                  {role.external ? "open_in_new" : "arrow_back"}
                </span>
              </span>
            </>
          );
          const className =
            "card flex h-full flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 transition hover-lift";
          const key = `role-${index}`;
          return role.external ? (
            <a key={key} href={role.href} target="_blank" rel="noreferrer" className={className}>
              {body}
            </a>
          ) : (
            <Link key={key} href={role.href} className={className}>
              {body}
            </Link>
          );
        })}
      </div>
      <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] px-4 py-3 text-[12px] leading-7 text-[var(--text-tertiary)]">
        ورود و داده بین هر سه دامنه مشترک نیست: زنوکس‌وب و زنوکس کنترل با یک هویت (Zenox ID) کار
        می‌کنند و زنوکس بکلینک حساب مستقل با کد یک‌بارمصرف پیامکی دارد. اطلاعات مشتری بین این
        سرویس‌ها جابه‌جا نمی‌شود.
      </p>
    </section>
  );
}
