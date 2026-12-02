from oarepo_runtime import current_runtime


def request_title(topic):
    """The method, the deposition's title and pid, shown instead of the request type's name."""
    info = topic.metadata.get("general_parameters", {}).get("record_information", {})
    title = (info.get("title") or "").strip() or "Untitled record"
    method = current_runtime.get_model_for_record(topic).code.upper()
    return f"{method}: {title} ({topic['id']})"
