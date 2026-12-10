import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { listMediaOptions } from "@/client/@tanstack/react-query.gen";
import type { MediaFileStatus } from "@/client/types.gen";

/**
 * 每个媒体库的条目计数. 后端没有按库聚合的统计端点, 只有列表的 total,
 * 因此对每个库取三次 limit=1 的列表: 全部 / 已识别 / 待处理.
 */
export interface LibraryMediaCounts {
  total: number;
  scraped: number;
  pending: number;
}

type CountKey = keyof LibraryMediaCounts;

interface CountRequest {
  libraryId: number;
  key: CountKey;
  status: MediaFileStatus | undefined;
}

const COUNT_KEYS: readonly { key: CountKey; status: MediaFileStatus | undefined }[] = [
  { key: "total", status: undefined },
  { key: "scraped", status: "scraped" },
  { key: "pending", status: "pending" },
];

export interface LibraryMediaCountsResult {
  counts: ReadonlyMap<number, LibraryMediaCounts>;
  isLoading: boolean;
}

export function useLibraryMediaCounts(libraryIds: readonly number[]): LibraryMediaCountsResult {
  // 调用方的 id 数组每次渲染都是新引用, 按内容拼键以免查询选项反复重建.
  const idsKey = libraryIds.join(",");
  const requests = useMemo<CountRequest[]>(() => {
    const ids = idsKey === "" ? [] : idsKey.split(",").map(Number);
    return ids.flatMap((libraryId) =>
      COUNT_KEYS.map(({ key, status }) => ({ libraryId, key, status })),
    );
  }, [idsKey]);

  const results = useQueries({
    queries: requests.map((request) => ({
      ...listMediaOptions({
        query: { library_id: request.libraryId, limit: 1, status: request.status },
      }),
      enabled: Number.isInteger(request.libraryId) && request.libraryId > 0,
    })),
  });

  const counts = new Map<number, LibraryMediaCounts>();
  requests.forEach((request, index) => {
    const total = results[index]?.data?.total;
    if (total == null) return;
    const entry = counts.get(request.libraryId) ?? { total: 0, scraped: 0, pending: 0 };
    entry[request.key] = total;
    counts.set(request.libraryId, entry);
  });

  return { counts, isLoading: results.some((result) => result.isLoading) };
}

/** 已识别占比; 尚未取到计数或库为空时返回 null, 由调用方决定显示什么. */
export function recognizedPercent(counts: LibraryMediaCounts | undefined): number | null {
  if (counts == null || counts.total === 0) return null;
  return Math.round((counts.scraped / counts.total) * 100);
}

export function formatMediaCount(value: number, language: string): string {
  return new Intl.NumberFormat(language).format(value);
}
