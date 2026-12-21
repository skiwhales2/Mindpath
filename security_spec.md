# MindPath Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}/...` belongs solely to the verified authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **No Cross-User Reads or Lists**: No user can read, list, create, update, or delete any document under another user's `{userId}` path.
3. **Immutable Ownership & Creation Timestamps**: `ownerId` (or `uid` on `/users/{userId}`) and `createdAt` can never be changed on `update`.
4. **Server Timestamp Integrity**: `createdAt` and `updatedAt` (and `earnedAt`) must equal `request.time`.
5. **Relational Parent Verification**: Subcollections (`/chunks`, `/kcs`, `/lessons`) validate that the parent `/materials/{materialId}` or `/courses/{courseId}` exists and is owned by `userId`.
6. **Immutable Attempt & Achievement Records**: Practice attempts and earned achievements cannot be retroactively edited (`update: if false`) so analytics and XP history remain trustworthy.
7. **Strict Key & Size Governance**: Every `create` enforces `keys().hasAll(...) && keys().hasOnly(...)`, every `update` enforces `affectedKeys().hasOnly(...)`, and every string/array enforces explicit size bounds.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `get(/users/userA)`.
2. **Unverified email write**: User A with `email_verified: false` attempts `set(/users/userA)`.
3. **UID spoofing on create**: User A creates `/users/userA/courses/c1` with `ownerId: "userB"`.
4. **Shadow field injection**: User A creates `/users/userA/courses/c1` with extra ghost field `isAdmin: true`.
5. **Oversized document ID poisoning**: User A creates `/users/userA/courses/${'x'.repeat(200)}`.
6. **Invalid ID regex**: User A creates `/users/userA/courses/bad$id` with illegal characters.
7. **Client-forged timestamp**: User A creates `/users/userA/courses/c1` with `createdAt: new Date(0)` instead of `serverTimestamp()`.
8. **Immutable field mutation**: User A updates `/users/userA/courses/c1` attempting to change `ownerId` or `createdAt`.
9. **Orphaned KC write**: User A creates `/users/userA/courses/missingCourse/kcs/kc1` where `missingCourse` does not exist.
10. **Attempt tampering**: User A updates `/users/userA/attempts/a1` to flip `isCorrect: true` and `xpAwarded: 99999`.
11. **Array flooding**: User A updates `/users/userA` with 100 `subjects` (exceeding max 15).
12. **Wildcard collection probe**: User A attempts `list(/users)` or `get(/test/unknown)`.
