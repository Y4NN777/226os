package config

import "errors"

// LoadIndustryFeed reads INDUSTRY_FEED, the switch of « À suivre » and of its refresh job (ADR-0020). It is off in every
// environment unless set to true: the server then contacts other sites.
func LoadIndustryFeed(getenv func(string) string) (bool, error) {
	switch getenv("INDUSTRY_FEED") {
	case "", "false":
		return false, nil
	case "true":
		return true, nil
	default:
		return false, errors.New("INDUSTRY_FEED must be true or false")
	}
}
