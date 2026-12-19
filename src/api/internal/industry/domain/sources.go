package domain

const (
	ccBy4   = "https://creativecommons.org/licenses/by/4.0/"
	ccBySa4 = "https://creativecommons.org/licenses/by-sa/4.0/"
)

// Sources is the list of ADR-0020. A source is added only with an explicit permission on its own pages, recorded in the
// table of the ADR: TestEverySourceIsInTheADR compares both.
var Sources = []Source{
	{
		Key: "cipesa", Name: "CIPESA", Feed: "https://cipesa.org/feed/", Host: "cipesa.org", Lang: "en",
		Theme: ThemeAfrica, License: License{"CC BY 4.0", ccBy4},
	},
	{
		Key: "global-voices", Name: "Global Voices", Feed: "https://fr.globalvoices.org/category/topics/technology/feed/",
		Host: "fr.globalvoices.org", Lang: "fr", Theme: ThemeAfrica, Category: "Afrique Sub-Saharienne",
		License: License{"CC BY 3.0", "https://creativecommons.org/licenses/by/3.0/"},
	},
	{
		Key: "mcp", Name: "Model Context Protocol", Feed: "https://blog.modelcontextprotocol.io/index.xml",
		Host: "blog.modelcontextprotocol.io", Lang: "en", Theme: ThemeAI, License: License{"CC BY 4.0", ccBy4},
	},
	{
		Key: "ropensci", Name: "rOpenSci", Feed: "https://ropensci.org/blog/index.xml", Host: "ropensci.org", Lang: "en",
		Theme: ThemeData, License: License{"CC BY", "https://ropensci.org/blog/"},
	},
	{
		Key: "okfn", Name: "Open Knowledge", Feed: "https://blog.okfn.org/feed/", Host: "blog.okfn.org", Lang: "en",
		Theme: ThemeData, License: License{"CC BY 4.0", ccBy4},
	},
	{
		Key: "web-dev", Name: "web.dev", Feed: "https://web.dev/static/blog/feed.xml", Host: "web.dev", Lang: "en",
		Theme: ThemeWeb, License: License{"CC BY 4.0", ccBy4},
	},
	{
		Key: "android", Name: "Android Developers", Feed: "https://developer.android.com/static/blog/atom.xml",
		Host: "developer.android.com", Lang: "en", Theme: ThemeMobile,
		License: License{"CC BY 2.5", "https://creativecommons.org/licenses/by/2.5/"},
	},
	{
		Key: "react-native", Name: "React Native", Feed: "https://reactnative.dev/blog/rss.xml", Host: "reactnative.dev",
		Lang: "en", Theme: ThemeMobile, License: License{"CC BY 4.0", ccBy4},
	},
	{
		Key: "espressif", Name: "Espressif", Feed: "https://developer.espressif.com/index.xml",
		Host: "developer.espressif.com", Lang: "en", Theme: ThemeEmbedded,
		License: License{"MIT", "https://github.com/espressif/developer-portal/blob/main/LICENSE"},
	},
	{
		Key: "solidity", Name: "Solidity", Feed: "https://www.soliditylang.org/feed.xml", Host: "soliditylang.org", Lang: "en",
		Theme: ThemeBlockchain, License: License{"CC BY-SA 4.0", ccBySa4},
	},
	{
		Key: "cert-fr", Name: "CERT-FR", Feed: "https://cert.cyber.gouv.fr/alerte/feed/", Host: "www.cert.cyber.gouv.fr", Lang: "fr",
		Theme: ThemeSecurity, License: License{"Licence Ouverte 2.0", "https://github.com/etalab/licence-ouverte/blob/master/LO.md"},
	},
	{
		Key: "eff", Name: "EFF", Feed: "https://www.eff.org/rss/updates.xml", Host: "www.eff.org", Lang: "en",
		Theme: ThemeSecurity, License: License{"CC BY 4.0", ccBy4},
	},
	{
		Key: "kubernetes", Name: "Kubernetes", Feed: "https://kubernetes.io/feed.xml", Host: "kubernetes.io", Lang: "en",
		Theme: ThemeInfrastructure, License: License{"CC BY 4.0", ccBy4},
	},
	{
		Key: "debian", Name: "Debian", Feed: "https://www.debian.org/News/news.fr", Host: "www.debian.org", Lang: "fr",
		Theme: ThemeInfrastructure, License: License{"MIT", "https://www.debian.org/license"},
	},
	{
		Key: "linuxfr", Name: "LinuxFr.org", Feed: "https://linuxfr.org/news.atom", Host: "linuxfr.org", Lang: "fr",
		Theme: ThemeOpenSource, License: License{"CC BY-SA 4.0", ccBySa4},
	},
	{
		Key: "framablog", Name: "Framablog", Feed: "https://framablog.org/feed/", Host: "framablog.org", Lang: "fr",
		Theme: ThemeOpenSource, License: License{"CC BY-SA 4.0", ccBySa4},
	},
	{
		Key: "osi", Name: "Open Source Initiative", Feed: "https://opensource.org/feed", Host: "opensource.org", Lang: "en",
		Theme: ThemeOpenSource, License: License{"CC BY 4.0", ccBy4},
	},
	{
		Key: "go", Name: "Go", Feed: "https://go.dev/blog/feed.atom", Host: "go.dev", Lang: "en",
		Theme: ThemeTools, License: License{"CC BY 4.0", ccBy4},
	},
	{
		Key: "rust", Name: "Rust", Feed: "https://blog.rust-lang.org/feed.xml", Host: "blog.rust-lang.org", Lang: "en",
		Theme: ThemeTools, License: License{"MIT", "https://github.com/rust-lang/blog.rust-lang.org/blob/master/LICENSE-MIT"},
	},
}

// SourceByKey finds a source of the list; ok is false for a key that is no longer in it.
func SourceByKey(key string) (Source, bool) {
	for _, s := range Sources {
		if s.Key == key {
			return s, true
		}
	}
	return Source{}, false
}

// SourceKeys is the key of every source of the list.
func SourceKeys() []string {
	out := make([]string, len(Sources))
	for i, s := range Sources {
		out[i] = s.Key
	}
	return out
}
