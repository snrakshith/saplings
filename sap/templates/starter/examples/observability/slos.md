# Example service objectives

These are starting points for discussion, not guarantees or validated targets. Set objectives from real user needs, workload and operational capacity.

- Availability: consider successful requests divided by eligible requests over a rolling window. Agree on which client errors and endpoints to exclude before calculating it.
- Latency: consider the p95 HTTP duration for important route templates, measured over a defined window. Set a separate threshold per workload.
- Browser experience: consider p75 LCP, INP and CLS for consented users and monitor sample size and traffic segments.

The included alert is a simple short-window 5xx warning. It is not a multi-window error-budget alert, and Alertmanager and paging destinations are not configured. Validate metric names, histogram buckets, route labels, alert evaluation and routing in the target deployment before relying on this template.
