import { ListPage } from "@/features/dashboard/screens/ListPage";
import { requireRecordTableAccess } from "@/features/platform/lib/current-user";

type Props = Parameters<typeof ListPage>[0];

export default async function Page(props: Props) {
  await requireRecordTableAccess((await props.params).listKey);
  return <ListPage {...props} />;
}
