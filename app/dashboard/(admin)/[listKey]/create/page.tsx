import { CreatePage } from "@/features/dashboard/screens/CreatePage";
import { requireRecordTableAccess } from "@/features/platform/lib/current-user";

type Props = Parameters<typeof CreatePage>[0];

export default async function Page(props: Props) {
  await requireRecordTableAccess((await props.params).listKey);
  return <CreatePage {...props} />;
}
