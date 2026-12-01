# Database and Streak Utilities for Anki-City
from aqt import mw

def get_today_reviews() -> int:
    """
    Counts the number of card reviews completed today (in the current scheduler day).
    """
    if not mw.col:
        return 0
    try:
        cutoff = mw.col.sched.day_cutoff
        start_of_day_ms = (cutoff - 86400) * 1000
        count = mw.col.db.scalar(
            "SELECT count(*) FROM revlog WHERE id >= ? AND ease > 0",
            start_of_day_ms
        )
        return count or 0
    except Exception as e:
        print(f"Anki-City: Error getting today's reviews: {e}")
        return 0

def get_streak_details(installation_time: int = 0) -> dict:
    """
    Calculates the current consecutive study streaks for 50, 100, 200, and 500 review thresholds.
    """
    if not mw.col:
        return {"streak_50": 0, "streak_100": 0, "streak_200": 0, "streak_500": 0, "today_reviews": 0}

    try:
        # Get the current scheduler day cutoff timestamp in seconds
        cutoff = mw.col.sched.day_cutoff
        
        # Limit reviews query to the last 365 days to keep execution extremely fast
        time_limit_ms = (cutoff - 365 * 86400) * 1000
        
        # Query raw review timestamps from SQLite
        # id represents the review time in milliseconds
        timestamps = mw.col.db.list(
            "SELECT id/1000 "
            "FROM revlog "
            "WHERE id > ? AND ease > 0 "
            "ORDER BY id DESC",
            time_limit_ms
        )
        
        if not timestamps:
            return {"streak_50": 0, "streak_100": 0, "streak_200": 0, "streak_500": 0, "today_reviews": 0}

        import math
        # Count reviews per relative day
        day_counts = {}
        for ts in timestamps:
            d = math.floor((ts - cutoff) / 86400.0)
            if d < 1:  # Only count days before the next cutoff
                actual_d = d if d < -1 else -1
                day_counts[actual_d] = day_counts.get(actual_d, 0) + 1
        
        today_reviews = day_counts.get(-1, 0)
        
        def calc_streak(T):
            yesterday_streak = 0
            check_day = -2
            while day_counts.get(check_day, 0) >= T:
                yesterday_streak += 1
                check_day -= 1
            if today_reviews >= T:
                return yesterday_streak + 1
            else:
                return yesterday_streak

        return {
            "streak_50": calc_streak(50),
            "streak_100": calc_streak(100),
            "streak_200": calc_streak(200),
            "streak_500": calc_streak(500),
            "today_reviews": today_reviews
        }
        
    except Exception as e:
        print(f"Anki-City: Error calculating streak details: {e}")
        return {"streak_50": 0, "streak_100": 0, "streak_200": 0, "streak_500": 0, "today_reviews": 0}

def get_streak(installation_time: int = 0) -> int:
    """Calculates the current consecutive study streak in days (using the 50 reviews milestone)."""
    return get_streak_details(installation_time)["streak_50"]
