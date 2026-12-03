"""metadata.title from general_parameters; run with pytest, no services needed."""

from models.synthetic import with_synthetic_metadata


def test_title_added_from_record_information():
    obj = {"id": "x", "metadata": {"general_parameters": {"record_information": {"title": "T"}}}}
    assert with_synthetic_metadata(obj)["metadata"]["title"] == "T"
    assert "title" not in obj["metadata"]  # input not modified


def test_stored_title_wins_and_missing_title_is_omitted():
    assert with_synthetic_metadata({"metadata": {"title": "stored"}})["metadata"]["title"] == "stored"
    assert "title" not in with_synthetic_metadata({"metadata": {}})["metadata"]
    assert with_synthetic_metadata({"id": "x"}) == {"id": "x"}
