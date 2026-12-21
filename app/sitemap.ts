import { MetadataRoute } from 'next';
import { homeContent, publishedContent } from '@/lib/server/content';
import { POSTS_PATH, postPath } from '@/lib/routes';
import { siteConfig } from '@/blog.config';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const postUrls = publishedContent.posts.flatMap(({ slugSegments }) => {
    const post = publishedContent.getPost(slugSegments);
    return post
      ? [{ url: `${siteConfig.url}${postPath(post.slug)}`, lastModified: new Date(post.modifiedAt ?? post.date) }]
      : [];
  });
  const newest = (times: number[]) => {
    const time = Math.max(...times);
    return Number.isFinite(time) && time > 0 ? new Date(time) : undefined;
  };
  const postTimes = postUrls.map((post) => post.lastModified.getTime());
  const homeModified = newest([
    ...postTimes,
    homeContent.modifiedAt ? Date.parse(homeContent.modifiedAt) : 0,
  ]);

  return [
    {
      url: siteConfig.url,
      lastModified: homeModified,
    },
    {
      url: `${siteConfig.url}${POSTS_PATH}`,
      lastModified: newest(postTimes),
    },
    ...postUrls,
  ];
}
