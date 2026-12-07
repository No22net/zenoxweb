import { redirect } from "next/navigation";
import { getCurrentUser, canAccessContractWorkspace } from "@/lib/auth";
import ContractForm from "@/components/admin/ContractForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "ثبت قرارداد جدید | پنل ادمین" };

export default async function NewContractPage() {
  const me = await getCurrentUser();
  if (!me || !canAccessContractWorkspace(me)) redirect("/admin");

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">ثبت قرارداد جدید</h1>
        <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
          بعد از مشاوره و تنظیم شرایط، قرارداد را با مبلغ، فایل PDF و جدول اقساط روی حساب کاربری مشتری ثبت کنید.
          اگر مشتری حساب نداشته باشد، سیستم خودکار برایش می‌سازد و ورود اولش با کد پیامکی انجام می‌شود.
        </p>
      </div>

      <div className="glass card p-6">
        <ContractForm />
      </div>
    </div>
  );
}
