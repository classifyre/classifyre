
# WorkflowDraftDto


## Properties

Name | Type
------------ | -------------
`cells` | [Array&lt;WorkflowCellDto&gt;](WorkflowCellDto.md)
`inputs` | [Array&lt;WorkflowInputDto&gt;](WorkflowInputDto.md)
`outputs` | [Array&lt;WorkflowOutputDto&gt;](WorkflowOutputDto.md)
`packages` | Array&lt;string&gt;
`variables` | object
`engineSourceId` | string
`storagePlaceId` | string

## Example

```typescript
import type { WorkflowDraftDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "cells": null,
  "inputs": null,
  "outputs": null,
  "packages": null,
  "variables": null,
  "engineSourceId": null,
  "storagePlaceId": null,
} satisfies WorkflowDraftDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowDraftDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


