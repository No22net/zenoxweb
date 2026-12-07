import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { privatePageMetadata } from "@/lib/seo";
import { updateStaffProfileAction } from "@/app/actions/profile";
import StaffProfileForm from "@/components/admin/StaffProfileForm";
import StaffGoogleSection from "@/components/admin/StaffGoogleSection";

export const dynamic = "force-dynamic";
export const metadata = privatePageMetadata("پروفایل من | پنل مدیریت");

type ProfileSearchParams = Promise<{ google?: string }>;

export default async function AdminProfilePage({ searchParams }: { searchParams: ProfileSearchParams }) {
  const me = await getCurrentUser();
  if (!me) redirect("/login");
  if (me.role !== "ADMIN" && me.role !== "OWNER") redirect("/support/profile");
  const params = await searchParams;

  return (
    <div className="space-y-4">
      <StaffProfileForm
        action={updateStaffProfileAction}
        name={me.name}
        email={me.email}
        nickname={me.nickname}
        jobTitle={me.jobTitle}
        bio={me.bio}
        avatar={me.avatar}
        roleLabel={me.role === "OWNER" ? "مالک" : "ادمین"}
      />
      <StaffGoogleSection
        returnTo="/admin/profile?google=linked"
        justLinked={params.google === "linked"}
      />
    </div>
  );
}
