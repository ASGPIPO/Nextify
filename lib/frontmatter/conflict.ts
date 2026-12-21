/**
 * 保存前的 sha 乐观锁判定，纯函数便于单测。
 *
 * - 两边都有 sha：必须一致，否则说明别处有新提交；
 * - 远端有、本地无 sha：说明作者是在"新建"一个路径已被占用的文章；
 * - 远端无、本地有 sha：说明文件在别处被删/改名了。
 * 返回 null 表示可以保存，否则返回给前端的 409 提示文案。
 */
export function resolveShaConflict(
  remoteSha: string | undefined,
  clientSha: string | undefined,
): string | null {
  if (remoteSha && clientSha) {
    return remoteSha === clientSha ? null : "文件在别处被修改过，请重新加载后再保存。";
  }
  if (remoteSha && !clientSha) {
    return "该路径已有文章。若要覆盖请先从列表选中它再编辑；否则请换一个路径。";
  }
  if (!remoteSha && clientSha) {
    return "该路径的文章已不存在（可能在别处被删除或改名），请重新加载。";
  }
  return null;
}
