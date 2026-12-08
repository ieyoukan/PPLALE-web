import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '@/components/site/SiteHeader';
import { Bi } from '@/i18n/Bi';
import { introVideo } from '@/lib/introVideo';
import { site } from '@/lib/site';
import styles from './page.module.css';

const { title, description, path, poster, contentPath, uploadDate, durationSeconds, sources } = introVideo;
const url = `${site.url}${path}`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: {
    title, description, url, siteName: site.name, locale: 'ja_JP', type: 'website',
    images: [{ url: poster, width: 1280, height: 720, alt: title }],
  },
  twitter: { card: 'summary_large_image', title, description, images: [poster] },
};

const videoData = {
  '@context': 'https://schema.org',
  '@type': 'VideoObject',
  name: title,
  description,
  thumbnailUrl: `${site.url}${poster}`,
  contentUrl: `${site.url}${contentPath}`,
  uploadDate,
  duration: `PT${durationSeconds}S`,
  inLanguage: 'ja',
  mainEntityOfPage: url,
};

export default function IntroMoviePage() {
  return (
    <div className={styles.page}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(videoData).replace(/</g, '\\u003c') }} />
      <SiteHeader />
      <section className={styles.content} aria-labelledby="intro-movie-title">
        <h1 className={styles.title} id="intro-movie-title">
          <Bi ja={title} en="PPLALE Trailer" />
        </h1>
        <video
          className={styles.video}
          aria-labelledby="intro-movie-title"
          poster={poster}
          width={1280}
          height={720}
          controls
          playsInline
          preload="metadata"
        >
          {sources.map(source => <source key={source.src} {...source} />)}
        </video>
        <Link href="/" prefetch={false} className={styles.homeLink} data-ui-title>
          <Bi ja="トップページへ" en="Go to the homepage" /> <span aria-hidden="true">→</span>
        </Link>
        <p className={styles.description}>
          <Bi ja={description} en="Meet the characters and cards of PPLALE, a card game born in VRChat, and see a match in action in about a minute." />
        </p>
      </section>
    </div>
  );
}
