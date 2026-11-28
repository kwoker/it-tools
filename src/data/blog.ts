// 博客文章统一排序：开站介绍（PINNED_POST）永远置顶，其余按发布日期倒序。
// 使用方：Blog.astro 左栏列表、blog/index.astro 首页默认文章——改置顶只动这里。
export const PINNED_POST = 'hello-madeqing';

interface PostLike {
  id: string;
  data: { pubDate: Date };
}

export function sortPosts<T extends PostLike>(posts: T[]): T[] {
  return [...posts].sort((a, b) => {
    const ap = a.id === PINNED_POST ? 1 : 0;
    const bp = b.id === PINNED_POST ? 1 : 0;
    if (ap !== bp) return bp - ap; // 置顶恒在最前
    return b.data.pubDate.valueOf() - a.data.pubDate.valueOf();
  });
}
