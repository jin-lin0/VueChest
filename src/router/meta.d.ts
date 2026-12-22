import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    adminLayout?: 'editor' | 'workspace'
    /** 后台面包屑中上级页面的路由名 */
    adminParent?: string
  }
}
