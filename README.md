# math-grading-app · בודקת

A Hebrew app that helps a high school math teacher grade scanned exam papers with Claude,
built around her existing grading skill.

- `docs/PLAN.md`: what we are building and why (start here)
- `prototype/index.html`: clickable prototype of every screen, sample data, no Claude calls
- `skill/SKILL.md`: the teacher's grading skill, the source of truth for the grading rules

The app runs inside the Claude desktop app as an artifact, so grading uses the teacher's
own Claude plan, with no API bill. See the plan for details.
