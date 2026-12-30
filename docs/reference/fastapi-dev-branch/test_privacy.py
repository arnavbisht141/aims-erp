"""The privacy boundary: what each role can and cannot see in the workspace snapshot."""

from .conftest import ids


async def ws(client) -> dict:
    res = await client.get("/workspace")
    assert res.status_code == 200, res.text
    return res.json()


async def test_workspace_requires_sign_in(anon):
    assert (await anon.get("/workspace")).status_code == 401


async def test_junior_sees_only_their_own_attendance_progress_and_assignments(login):
    data = await ws(await login("m06"))
    assert data["me"] == "m06"
    assert {r["memberId"] for r in data["attendanceRecords"]} == {"m06"}
    assert {p["memberId"] for p in data["progressItems"]} == {"m06"}
    assert {a["memberId"] for a in data["assignments"]} == {"m06"}
    # Sessions are only listed where the person has a record of their own.
    assert {r["sessionId"] for r in data["attendanceRecords"]} >= {s["id"] for s in data["attendanceSessions"]}


async def test_member_sees_no_one_elses_individual_records(login):
    data = await ws(await login("m04"))
    for key in ("attendanceRecords", "progressItems", "assignments"):
        assert {r["memberId"] for r in data[key]} <= {"m04"}, key


async def test_leads_see_everyones_records(login):
    data = await ws(await login("m02"))
    assert {"m06", "m07", "m08", "m09"} <= {r["memberId"] for r in data["progressItems"]}
    assert {"m06", "m07", "m08"} <= {r["memberId"] for r in data["attendanceRecords"]}
    assert len({a["memberId"] for a in data["assignments"]}) > 1


async def test_attendance_manager_sees_attendance_but_not_progress(login):
    data = await ws(await login("m13"))
    assert len({r["memberId"] for r in data["attendanceRecords"]}) > 3
    assert {p["memberId"] for p in data["progressItems"]} <= {"m13"}
    assert {a["memberId"] for a in data["assignments"]} <= {"m13"}


async def test_emails_are_only_visible_to_the_person_and_leads(login):
    junior = await ws(await login("m06"))
    emails = {m["id"]: m["email"] for m in junior["members"]}
    assert emails["m06"] == "arjun.nair@aims.example"
    assert all(e == "" for i, e in emails.items() if i != "m06")
    lead = await ws(await login("m02"))
    assert all(m["email"] for m in lead["members"])


async def test_password_hashes_never_leave_the_server(login):
    raw = (await (await login("m01")).get("/workspace")).text.lower()
    assert "argon2" not in raw and "passwordhash" not in raw and "password_hash" not in raw


async def test_pending_suggestions_are_hidden_from_other_members(login):
    # r13 is pending and was suggested by m07.
    assert "r13" not in ids((await ws(await login("m06")))["resources"])
    assert "r13" in ids((await ws(await login("m07")))["resources"])  # the submitter
    assert "r13" in ids((await ws(await login("m02")))["resources"])  # a reviewer


async def test_tasks_are_limited_to_assignee_creator_and_leads(login):
    junior = await ws(await login("m06"))
    assert all(t["assigneeId"] == "m06" or t["createdBy"] == "m06" for t in junior["tasks"])
    assert "t08" not in ids(junior["tasks"])  # someone else's task
    admin = await ws(await login("m01"))
    assert "t08" in ids(admin["tasks"]) and len(admin["tasks"]) == 9


async def test_comments_follow_the_visibility_of_what_they_are_on(login):
    junior = await ws(await login("m06"))
    visible_tasks = ids(junior["tasks"])
    for c in junior["comments"]:
        if c["parentType"] == "task":
            assert c["parentId"] in visible_tasks


async def test_invitations_are_admin_only(login):
    assert (await ws(await login("m02")))["invitations"] == []
    assert len((await ws(await login("m01")))["invitations"]) == 3


async def test_other_peoples_votes_are_anonymised(login):
    data = await ws(await login("m02"))  # a lead, who can see pl1 results
    pl1 = [v for v in data["votes"] if v["pollId"] == "pl1"]
    assert len(pl1) == 5
    assert {v["memberId"] for v in pl1} - {"m02"} and all(
        v["memberId"] == "m02" or v["memberId"].startswith("voter-") for v in pl1
    )
    assert not {"m04", "m05", "m07", "m09"} & {v["memberId"] for v in pl1}


async def test_results_stay_hidden_until_the_visibility_rule_allows(login):
    junior = await login("m06")  # has not voted in pl1 (after_vote) or pl2 (after_close)
    data = await ws(junior)
    assert [v for v in data["votes"] if v["pollId"] in ("pl1", "pl2")] == []
    # Closed polls show results to everyone.
    assert len([v for v in data["votes"] if v["pollId"] == "pl3"]) == 9
    # After voting in pl1 the junior can see its results.
    assert (await junior.post("/polls/pl1/votes", json={"optionId": "pl1-o1"})).status_code == 201
    after = await ws(junior)
    assert len([v for v in after["votes"] if v["pollId"] == "pl1"]) == 6
    assert any(v["memberId"] == "m06" for v in after["votes"] if v["pollId"] == "pl1")
    # pl2 only shows results once it closes, so the junior still sees nothing for it.
    assert [v for v in after["votes"] if v["pollId"] == "pl2"] == []
