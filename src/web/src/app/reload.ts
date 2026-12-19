/** The open page. An object, so a test can watch the reload that jsdom does not do. */
export const currentPage = {
  /** Loads the page again. Only ever called by a person's click, so it can never loop. */
  reload: (): void => {
    window.location.reload();
  },
};
