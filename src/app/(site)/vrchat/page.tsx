import '@/app/panda.css';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { SitePage, SitePanel } from '@/components/site/SitePage';
import { OrnateFrame } from '@/components/shared/ui/ornament/OrnateFrame';
import { Bi } from '@/i18n/Bi';
import { VRCHAT_WORLD_URL } from '@/lib/communityLinks';
import { site } from '@/lib/site';
import styles from './page.module.css';

const title = 'VRChatでプレイ | ぷぷりえーる';
const description = 'VRChatのぷぷりえーるのワールドで、お菓子を奪い合うカードゲームを遊ぼう。ワールドで使うデッキを組んで、デッキコードをコピーできます。';
const worldImage = '/images/home/movie-poster.webp';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/vrchat/' },
  openGraph: {
    title, description, url: '/vrchat/', siteName: site.name, locale: 'ja_JP', type: 'website',
    images: [{ url: worldImage, width: 1280, height: 720, alt: 'ぷぷりえーるのVRChatワールド' }],
  },
  twitter: { card: 'summary_large_image', title, description, images: [worldImage] },
};

export default function VrchatPage() {
  return (
    <SitePage ja="VRChatでプレイ" en="Play in VRChat">
      <SitePanel className={styles.panel}>
        <Image src={worldImage} alt="" width={1280} height={720} sizes="(max-width: 820px) 88vw, 730px" preload className={styles.world} />
        <div className={styles.actions}>
          <OrnateFrame as="a" href={VRCHAT_WORLD_URL} target="_blank" rel="noopener noreferrer" size="line" className={styles.worldLink} data-ui-title>
            <Bi ja="ワールドを開く" en="Open the world" /> <span aria-hidden="true">↗</span>
          </OrnateFrame>
          <OrnateFrame as={Link} href="/build" prefetch={false} size="line" className={styles.deckLink} data-ui-title>
            <Bi ja="デッキをつくる" en="Build a deck" /> <span aria-hidden="true">→</span>
          </OrnateFrame>
        </div>
        <p className={styles.note}>
          <Bi ja="ワールドで使うデッキを組んで、デッキコードをコピーできます。" en="Build a deck and copy its code to use in the VRChat world." />
        </p>
      </SitePanel>
    </SitePage>
  );
}
