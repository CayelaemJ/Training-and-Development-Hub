using System;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Xunit;

namespace CABO.Native.Tests;

public class SchoolWrittenWorkTests
{
    [Fact]
    public async Task RequestsUseSchoolScopeAndPendingReceiptsHaveNoMark()
    {
        var handler = new StubHandler(request => request.Uri.AbsolutePath.EndsWith("/9", StringComparison.Ordinal)
            ? StubHandler.Json("""{"id":9,"title":"Fractions","questions":[{"prompt":"Explain half.","maxMarks":2}],"receipt":{"submittedAt":"2026-12-04T12:00:00Z","result":null}}""")
            : StubHandler.Json("""{"items":[{"id":9,"title":"Fractions"}],"next":9}"""));
        using var service = Fixtures.Service(handler);
        var page = await service.AssignmentsAsync(3, 4, CancellationToken.None);
        Assert.Equal(9, page.Next);
        var work = await service.WrittenAssignmentAsync(3, Assert.Single(page.Items).Id, CancellationToken.None);
        Assert.Equal("Explain half.", Assert.Single(work.Questions).Prompt);
        Assert.Null(Assert.IsType<WrittenAssignmentReceipt>(work.Receipt).Result);
        Assert.Equal("/api/organizations/3/written-work?after=4", handler.Requests.First().Uri.PathAndQuery);
        Assert.Equal("/api/organizations/3/written-work/9", handler.Requests.Last().Uri.AbsolutePath);
    }

    [Fact]
    public async Task SubmissionTrimsAnswersAndRejectsNonPersistableInputBeforeTransport()
    {
        var handler = new StubHandler(_ => StubHandler.Json("""{"submittedAt":"2026-12-04T12:00:00Z","result":null}"""));
        using var service = Fixtures.Service(handler);
        await Assert.ThrowsAsync<ArgumentException>(() => service.SubmitWrittenAssignmentAsync(3, 9, new[] { "one\0" }, CancellationToken.None));
        await Assert.ThrowsAsync<ArgumentException>(() => service.SubmitWrittenAssignmentAsync(3, 9,
            Enumerable.Repeat(new string('é', 6000), 15).ToArray(), CancellationToken.None));
        Assert.Empty(handler.Requests);
        var receipt = await service.SubmitWrittenAssignmentAsync(3, 9, new[] { " One half. " }, CancellationToken.None);
        Assert.Null(receipt.Result);
        var request = Assert.Single(handler.Requests);
        Assert.Equal("POST", request.Method.Method);
        using var json = JsonDocument.Parse(request.Body!);
        Assert.Equal("One half.", json.RootElement.GetProperty("answers")[0].GetString());
    }

    [Fact]
    public async Task CursorMustAdvanceAndAssignmentIdMustMatchTheResponse()
    {
        var handler = new StubHandler(_ => StubHandler.Json("""{"id":8,"items":[{"id":9,"title":"Fractions"}],"next":9,"questions":[{"prompt":"Explain half.","maxMarks":2}]}"""));
        using var service = Fixtures.Service(handler);
        await Assert.ThrowsAsync<JsonException>(() => service.AssignmentsAsync(3, 9, CancellationToken.None));
        await Assert.ThrowsAsync<JsonException>(() => service.WrittenAssignmentAsync(3, 9, CancellationToken.None));
    }
}
