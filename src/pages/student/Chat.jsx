import { useAuth } from "../../lib/auth";
import ChatView from "../../components/ChatView";
import { PageTitle } from "../../components/ui";
import { t } from "../../lib/i18n";

export default function StudentChat() {
  const { me } = useAuth();
  return (
    <div className="stack chat-page">
      <PageTitle>{t("المحادثة مع الإدارة")}</PageTitle>
      <ChatView studentId={me.id} meId={me.id} emptyText={t("اكتب سؤالك هنا وستردّ عليك الإدارة.")} />
    </div>
  );
}
