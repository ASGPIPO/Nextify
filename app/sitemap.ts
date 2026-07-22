import { MetadataRoute } from 'next';
import { getAllPosts } from '@/lib/content';
import { siteConfig } from '@/blog.config';

export default function sitemap(): MetadataRoute.Sitemap {
  // Get all non-private public posts
  const posts = getAllPosts(false);
  
  const postUrls = posts.map((post) => ({
    url: `${siteConfig.url}/posts/${post.slug}`,
    lastModified: new Date(post.date),
  }));

  return [
    {
      url: siteConfig.url,
      lastModified: new Date(),
    },
    {
      url: `${siteConfig.url}/posts`,
      lastModified: new Date(),
    },
    ...postUrls,
  ];
}
