/**
 * Developer pages (Connect website, Content model). Client-facing deployments turn them off with
 * VITE_DEVELOPER_TOOLS=false so editors only see their content; the routes are removed too.
 */
export const DEVELOPER_TOOLS = import.meta.env.VITE_DEVELOPER_TOOLS !== 'false';
