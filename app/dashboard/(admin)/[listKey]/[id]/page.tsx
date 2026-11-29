import { ItemPage } from "@/features/dashboard/screens/ItemPage";
import { requireRecordTableAccess } from "@/features/platform/lib/current-user";

type Props = Parameters<typeof ItemPage>[0];

export default async function Page(props: Props) {
  await requireRecordTableAccess((await props.params).listKey);
  return <ItemPage {...props} />;
}
