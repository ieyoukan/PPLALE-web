import type { Metadata } from 'next';
import CommunityPage from '@/components/community/CommunityPage';

export const metadata: Metadata = {
  title: 'コミュニティ',
  description: 'VRChatでぷぷりえーるを遊ぶ方へ。VRChatグループ、デッキ構築、Discordサーバーと大会をご案内します。',
  alternates: { canonical: '/community/' },
};

export default function Community() {
  return <CommunityPage />;
}
