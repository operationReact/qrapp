import { apiClient } from "./index";

export const NAVIGATION_VISIBILITY_KEY = ["admin-navigation-visibility"];
export const getNavigationVisibility = () =>
  apiClient.get("/admin/navigation-visibility").then(r => r.data);
export const updateNavigationVisibility = visibility =>
  apiClient.put("/admin/navigation-visibility", visibility).then(r => r.data);
