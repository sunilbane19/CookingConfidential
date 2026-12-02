# Cooking Confidential — Version 2.2.2

**Status:** Frozen — deployed to Live and verified by the user  
**Date:** 2 December 2026  
**Live site:** https://cookingconfidential.in/  
**Repository:** https://github.com/sunilbane19/CookingConfidential  
**Release baseline commit:** `027facd626c676884fc11e464e373f8f3de15026`

## Release scope

Version 2.2.2 is a verified feature release following Version 2.2.1.

### Cooking Mode
- Added a Cook action to the recipe detail view.
- Displays the complete method at once in a large, readable format rather than one step at a time.
- Presents numbered/bulleted method points on separate lines.
- Provides a one-click ingredients checklist.

### Recipe text and data cleanup
- Corrected method formatting for the approved recipe list.
- Cleaned encoded `&nbsp;` / `nbsp` residue in recipe text fields.
- Verified the recipe database had no remaining `nbsp` residue at the time of cleanup.

### Admin and backup/restore
- Admin navigation separates Users and Backup / Restore into individual sections.
- User list is placed after Add user.
- Added complete ZIP backup and restore workflow.
- Added individual recipe export/import from backup.
- Fixed backup module loading and download behavior.

### Live stability
- Preserved the existing recipe-filter return state and cuisine-loading fixes.
- Refreshed application asset cache versions for the deployed changes.

## Verification and sign-off
- Cooking Mode and the Admin/Backup changes were deployed to Live.
- The user confirmed the Live changes are verified.

## Freeze and change control
- Freeze Version 2.2.2 as the current Live baseline.
- Do not make further feature or data changes directly on Live.
- All future development and fixes must be made on Staging, tested, and promoted only after explicit approval.
- Use Version 2.2.3 for the next targeted patch, or Version 2.3.0 for the next planned feature release.
