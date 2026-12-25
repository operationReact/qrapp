import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { apiClient } from "./index";

const data = response => response.data;
// Everything starts with "hall-of-happiness" so that sharing, blocking and moderating refresh it too.
export const wallFeedOptions = (locationId, type = "") => infiniteQueryOptions({
  queryKey: ["hall-of-happiness", "wall", locationId ?? null, type],
  queryFn: ({ pageParam }) => apiClient.get("/api/wall/posts", { params: { ...(locationId != null ? { locationId } : {}), ...(type ? { type } : {}), page: pageParam } }).then(data),
  initialPageParam: 0, getNextPageParam: (last, pages) => (last?.more ? pages.length : undefined), staleTime: 60_000,
});
export const wallPostOptions = id => queryOptions({ queryKey: ["hall-of-happiness", "wall-post", id], queryFn: () => apiClient.get(`/api/wall/posts/${id}`).then(data), enabled: Boolean(id), staleTime: 60_000, retry: false });
export const partyMenusOptions = queryOptions({ queryKey: ["party-menus"], queryFn: () => apiClient.get("/api/wall/party-menus").then(data), staleTime: 60_000 });
export const lovePost = (id, loved) => apiClient[loved ? "put" : "delete"](`/api/wall/posts/${id}/love`).then(data);
/** Only for the results screen, so a failure is never shown. */
export const seenPosts = (ids, booking = false) => apiClient.post("/api/wall/seen", { ids, booking }).catch(() => {});
export const wallPosts = query => (query.data?.pages || []).flatMap(page => page?.posts || []);

export const adminPartyMenus = () => apiClient.get("/api/admin/wall/menus").then(data);
export const savePartyMenu = menu => apiClient.put("/api/admin/wall/menus", menu).then(data);
export const deletePartyMenu = id => apiClient.delete(`/api/admin/wall/menus/${id}`).then(data);
export const saveWallReward = amount => apiClient.put("/api/admin/wall/reward", { amount }).then(data);
export const wallResults = range => apiClient.get("/api/admin/wall/results", { params: range }).then(data);
export const payWallReward = id => apiClient.post(`/api/admin/wall/rewards/${id}/pay`).then(data);
