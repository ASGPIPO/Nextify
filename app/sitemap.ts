import { MetadataRoute } from 'next';
import { publishedContent } from '@/lib/server/content';
import { POSTS_PATH, postPath } from '@/lib/routes';
import { siteConfig } from '@/blog.config';

export default function sitemap(): MetadataRoute.Sitemap {
  const postUrls = publishedContent.posts.map((post) => ({
    url: `${siteConfig.url}${postPath(post.slug)}`,
    lastModified: new Date(post.date),
  }));

  return [
    {
      url: siteConfig.url,
      lastModified: new Date(),
    },
    {
      url: `${siteConfig.url}${POSTS_PATH}`,
      lastModified: new Date(),
    },
    ...postUrls,
  ];
}
