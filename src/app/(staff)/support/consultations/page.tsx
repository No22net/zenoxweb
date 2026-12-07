import { requireSupportAgent } from "@/lib/auth";
import { getConsultationQueue } from "@/lib/queries-v2";
import { faDate } from "@/lib/format";
import ConsultationRow from "./ConsultationRow";
import { serviceKindLabel } from "@/lib/service-kinds";

export const dynamic = "force-dynamic";

export const metadata = { title: "درخواست‌های مشاوره | پنل پشتیبانی" };

const statusLabel: Record<string, string> = {
  NEW: "جدید",
  CONTACTED: "تماس گرفته شد",
  DONE: "انجام شد",
  CLOSED: "بسته",
};

/**
 * صف درخواست‌های مشاوره — نسخه ۲.۰.۲: علاوه بر مشاهده، وضعیت هر درخواست
 * (جدید/تماس/انجام/بسته) و یادداشت داخلی همین‌جا قابل ثبت است؛ قبلاً فقط
 * جدول خواندنی بود.
 */
export default async function SupportConsultationsPage() {
  await requireSupportAgent();
  const rows = await getConsultationQueue();

  return (
    <div className="space-y-6">
      <header>
        <p className="text-label">پشتیبانی</p>
        <h1 className="mt-2 text-2xl font-bold">درخواست‌های مشاوره</h1>
        <p className="mt-1 text-sm opacity-60">
          وضعیت هر درخواست را بعد از تماس به‌روز کنید تا هیچ سرنخی گم نشود.
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center opacity-60">
          هنوز درخواستی ثبت نشده است.
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((c) => (
            <ConsultationRow
              key={c.id}
              row={{
                id: c.id,
                name: c.name,
                phone: c.phone,
                email: c.email,
                kindLabel: serviceKindLabel(c.serviceKind),
                statusLabel: statusLabel[c.status] ?? c.status,
                status: c.status,
                adminNote: c.adminNote,
                createdAt: faDate(c.createdAt),
                phoneVerified: c.phoneVerified,
                sourcePage: c.sourcePage,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
