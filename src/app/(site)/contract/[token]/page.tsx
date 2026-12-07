import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { faDate } from "@/lib/format";
import { getContractByToken } from "@/lib/queries-v2";
import { Reveal } from "@/components/motion/primitives";
import ContractApproveForm from "./ContractApproveForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "قرارداد و تایید",
  robots: { index: false },
};

type Params = Promise<{ token: string }>;

export default async function ContractPage({ params }: { params: Params }) {
  const { token } = await params;
  const contract = await getContractByToken(token);
  if (!contract) notFound();
  const approved = contract.status === "APPROVED";

  return (
    <Reveal as="div" className="mx-auto max-w-2xl space-y-6 pt-6">
      <div className="space-y-2 text-center">
        <p className="eyebrow justify-center">قرارداد</p>
        <h1 className="display text-2xl text-[var(--text-primary)] md:text-3xl">{contract.title}</h1>
        <p className="text-xs text-[var(--text-tertiary)]">
          {contract.customerName} — {faDate(contract.createdAt)}
        </p>
      </div>

      {contract.summary && (
        <p className="rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-4 py-3 text-xs leading-7 text-[var(--text-secondary)]">
          {contract.summary}
        </p>
      )}

      <div className="card flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5">
        <div>
          <p className="text-sm font-bold text-[var(--text-primary)]">متن کامل قرارداد (PDF)</p>
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            قبل از تایید، فایل را کامل مطالعه کنید.
          </p>
        </div>
        <a href={contract.pdfPath} target="_blank" rel="noreferrer" className="btn btn-ghost shrink-0">
          <span className="material-symbols text-base" aria-hidden>download</span>
          دانلود PDF
        </a>
      </div>

      {approved ? (
        <div className="space-y-2 rounded-lg border border-emerald-300 bg-emerald-50 p-6 text-center">
          <p className="text-lg font-bold text-emerald-700">✅ این قرارداد تایید شده است</p>
          <p className="text-xs leading-6 text-emerald-800">
            تاییدکننده: {contract.approvedName} — {faDate(contract.approvedAt!)}
          </p>
        </div>
      ) : (
        <ContractApproveForm token={token} />
      )}
    </Reveal>
  );
}
