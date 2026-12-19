package transport

import (
	"encoding/json"
	"net/http"

	"github.com/Y4NN777/226os/src/api/internal/identity/service"
	"github.com/Y4NN777/226os/src/api/internal/platform/apigen"
	"github.com/Y4NN777/226os/src/api/internal/platform/apperr"
	"github.com/Y4NN777/226os/src/api/internal/platform/httpx"
)

// RequestAccountDeletion serves POST /me/deletion (ADR-0019): the member, with their password again. The session cookie
// is cleared, since every session has ended.
func (h *Handler) RequestAccountDeletion(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	session, err := resolveSession(r, h.svc, h.sessionPlain(r))
	if err != nil {
		writeErr(h.logger, w, r, err)
		return
	}
	var body apigen.AccountDeletionRequest
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		writeErr(h.logger, w, r, err)
		return
	}
	eraseAfter, err := h.svc.RequestDeletion(r.Context(), session.Account, derefStr(body.Password))
	if err != nil {
		writeErr(h.logger, w, r, err)
		return
	}
	h.clearSessionCookie(w)
	writeJSON(w, http.StatusAccepted, apigen.AccountDeletion{EraseAfter: eraseAfter})
}

// CancelAccountDeletion serves POST /auth/deletion/cancel (ADR-0019): anonymous, with the e-mail and the password. It
// opens no session.
func (h *Handler) CancelAccountDeletion(w http.ResponseWriter, r *http.Request) {
	var body apigen.SignInRequest
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		writeErr(h.logger, w, r, err)
		return
	}
	if err := h.svc.CancelDeletion(r.Context(), service.SignInInput{
		Email: string(body.Email), Password: derefStr(body.Password), IP: clientIP(r),
	}); err != nil {
		writeErr(h.logger, w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ExportMyData serves GET /me/export (ADR-0019): the member's own data as a file, never stored by a cache.
func (h *Handler) ExportMyData(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	session, err := resolveSession(r, h.svc, h.sessionPlain(r))
	if err != nil {
		writeErr(h.logger, w, r, err)
		return
	}
	out, err := h.svc.ExportMyData(r.Context(), session.Account)
	if err != nil {
		writeErr(h.logger, w, r, err)
		return
	}
	body, err := exportJSON(out)
	if err != nil {
		writeErr(h.logger, w, r, apperr.Wrap(apperr.CodeInternal, err))
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="open-stack-export.json"`)
	writeJSON(w, http.StatusOK, body)
}

func exportJSON(e service.Export) (apigen.AccountExport, error) {
	acct, err := accountJSON(e.Account)
	if err != nil {
		return apigen.AccountExport{}, err
	}
	out := apigen.AccountExport{
		ExportedAt: e.ExportedAt, Account: acct, Profile: myProfileJSON(e.Profile), Complete: e.Complete,
		Entries: make([]apigen.ExportEntry, len(e.Entries)),
	}
	for i, en := range e.Entries {
		id, err := parseUUID(en.ID)
		if err != nil {
			return apigen.AccountExport{}, err
		}
		out.Entries[i] = apigen.ExportEntry{Kind: apigen.ExportEntryKind(en.Kind), Id: id, CreatedAt: en.CreatedAt.UTC()}
		if err := json.Unmarshal(en.Data, &out.Entries[i].Data); err != nil {
			return apigen.AccountExport{}, err
		}
	}
	return out, nil
}
