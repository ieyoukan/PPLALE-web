import type { Metadata } from 'next';
import CommunityPage from '@/components/community/CommunityPage';

export const metadata: Metadata = {
  title: 'コミュニティ',
  description: 'ぷぷりえーるのDiscordサーバーと大会の案内。日程やレギュレーションはDiscordでお知らせします。',
  alternates: { canonical: '/community' },
};

export default function Community() {
  return <CommunityPage />;
}
