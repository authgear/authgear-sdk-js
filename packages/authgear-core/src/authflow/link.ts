import URL from "core-js-pure/features/url";

/**
 * The `code` query parameter of a link of an email or SMS, or undefined when the link has none.
 *
 * A `+` is a space, then `%XX` is decoded, as Go's `url.ParseQuery` does. The fragment is not read.
 * A malformed escape is kept as text, so such a code reaches the server, which rejects it.
 *
 * @internal
 */
export function _authflowLinkCode(link: string): string | undefined {
  let url;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  const codes = url.searchParams.getAll("code");
  for (let i = 0; i < codes.length; ++i) {
    if (codes[i] !== "") {
      return codes[i];
    }
  }
  return undefined;
}
