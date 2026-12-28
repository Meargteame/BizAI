/**
 * Runs before anything is shown. The server cannot know who is signed in, so
 * "/" always arrives as the landing page. Owners should not see it flash by
 * on the way to their dashboard. See components/Home.jsx.
 */
export const HIDE_FOR_OWNERS = "try{if(location.pathname==='/'&&localStorage.getItem('bizai_token'))document.documentElement.dataset.checking=''}catch{}";
