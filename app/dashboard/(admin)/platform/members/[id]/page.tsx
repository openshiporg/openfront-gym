import MemberDetailPage from "@/features/platform/members/screens/MemberDetailPage";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return <MemberDetailPage id={id} />;
}
